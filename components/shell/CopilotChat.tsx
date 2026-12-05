"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { useBo } from "./BoContext";
import { money } from "@/components/ui";

export type ChatMsg = { role: "user" | "assistant"; text: string; provider?: string };

type CopilotAction =
  | { type: "navigate"; href: string }
  | { type: "open_protect"; agentId?: string; intent: "protect" | "unprotect" }
  | { type: "protect_all" }
  | { type: "total_spend" };

const TIMEOUT_MS = 25000;

type CopilotChatValue = {
  msgs: ChatMsg[];
  busy: boolean;
  send: (text: string) => Promise<void>;
};

const CopilotChatContext = createContext<CopilotChatValue | null>(null);

export function CopilotChatProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const {
    selection,
    fleet,
    agents,
    openProtectModal,
    setMapView,
    select,
    confirmProtectChange,
    setCopilotMode,
  } = useBo();
  const [msgs, setMsgs] = useState<ChatMsg[]>([
    {
      role: "assistant",
      text: "Hi — I’m Leash. Ask from the bottom bar anytime — total spend, protect an agent, or open Connections.",
      provider: "gemini",
    },
  ]);
  const [busy, setBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const runActions = useCallback(
    (actions: CopilotAction[]): string[] => {
      const notes: string[] = [];
      for (const a of actions) {
        if (a.type === "navigate") {
          if (a.href === "/") {
            setMapView({ level: "company" });
            select({ type: "page", name: "Home" });
          }
          router.push(a.href);
          notes.push(
            `Opened ${a.href === "/mandates" ? "Budgets" : a.href === "/connectors" ? "Connections" : a.href}.`,
          );
        }
        if (a.type === "total_spend") {
          const total = agents.reduce((s, x) => s + x.spent, 0);
          const budget = agents.reduce((s, x) => s + x.budget, 0);
          notes.push(`Live total spend: ${money(total)} of ${money(budget)} across ${agents.length} agents.`);
        }
        if (a.type === "protect_all") {
          const open = agents.filter((x) => !x.protected);
          if (!open.length) notes.push("Every agent is already Protected.");
          else {
            open.forEach((x) => confirmProtectChange(x.id, true));
            notes.push(`Protected ${open.length} agent${open.length === 1 ? "" : "s"}.`);
          }
        }
        if (a.type === "open_protect") {
          const target =
            (a.agentId && agents.find((x) => x.id === a.agentId)) ||
            (selection.type === "agent" ? agents.find((x) => x.id === selection.id) : undefined) ||
            agents.find((x) => (a.intent === "protect" ? !x.protected : x.protected));
          if (target) {
            openProtectModal(target.id, a.intent);
            notes.push(`Opened ${a.intent === "protect" ? "Protect" : "Unprotect"} for ${target.name}.`);
          } else notes.push("No matching agent — pick one on the map first.");
        }
      }
      return notes;
    },
    [agents, selection, router, setMapView, select, confirmProtectChange, openProtectModal],
  );

  const send = useCallback(
    async (text: string) => {
      const message = text.trim();
      if (!message || busy) return;
      setCopilotMode((m) => (m === "hidden" ? "docked" : m));
      setMsgs((m) => [...m, { role: "user", text: message }]);
      setBusy(true);
      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;
      const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
      try {
        const fleetSummary = fleet
          .map(
            (n) =>
              `${n.name}: protected=${n.protected} spent=${n.spent}/${n.budget} dept=${n.deptId}`,
          )
          .join("; ");
        const res = await fetch("/api/copilot", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ message, selection, fleetSummary }),
          signal: ac.signal,
        });
        const json = (await res.json()) as {
          text?: string;
          provider?: string;
          error?: string;
          actions?: CopilotAction[];
        };
        const notes = runActions(json.actions ?? []);
        const body = [json.text || json.error || "No reply", notes.length ? `\n\n${notes.join(" ")}` : ""]
          .join("")
          .trim();
        setMsgs((m) => [...m, { role: "assistant", text: body, provider: json.provider || "gemini" }]);
      } catch (e) {
        const aborted = e instanceof DOMException && e.name === "AbortError";
        const local: CopilotAction[] = [];
        const lower = message.toLowerCase();
        if (lower.includes("total spend") || lower.includes("how much")) local.push({ type: "total_spend" });
        if (lower.includes("protect all") || lower.includes("protect every")) local.push({ type: "protect_all" });
        if (lower.includes("unprotect")) local.push({ type: "open_protect", intent: "unprotect" });
        else if (/\bprotect\b/.test(lower)) local.push({ type: "open_protect", intent: "protect" });
        if (lower.includes("all agents") || lower.includes("budgets")) local.push({ type: "navigate", href: "/mandates" });
        const notes = runActions(local);
        setMsgs((m) => [
          ...m,
          {
            role: "assistant",
            text:
              (aborted
                ? "Timed out — ran what I could locally."
                : e instanceof Error
                  ? e.message
                  : "Copilot failed") + (notes.length ? `\n\n${notes.join(" ")}` : ""),
            provider: aborted ? "local" : "demo",
          },
        ]);
      } finally {
        clearTimeout(timer);
        setBusy(false);
      }
    },
    [busy, fleet, selection, runActions, setCopilotMode],
  );

  const value = useMemo(() => ({ msgs, busy, send }), [msgs, busy, send]);
  return <CopilotChatContext.Provider value={value}>{children}</CopilotChatContext.Provider>;
}

export function useCopilotChat() {
  const ctx = useContext(CopilotChatContext);
  if (!ctx) throw new Error("useCopilotChat must be used within CopilotChatProvider");
  return ctx;
}
