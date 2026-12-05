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
import { DEPTS } from "@/lib/demo/fleet";

export type CopilotLink = { label: string; href: string };
export type CopilotResultRow = { label: string; value: string; tone?: "ok" | "warn" | "danger" | "muted" };
export type CopilotPanel = {
  title: string;
  rows: CopilotResultRow[];
  links: CopilotLink[];
};

export type ChatMsg = {
  role: "user" | "assistant";
  text: string;
  provider?: string;
  panel?: CopilotPanel;
};

type CopilotAction =
  | { type: "navigate"; href: string }
  | { type: "open_protect"; agentId?: string; intent: "protect" | "unprotect" }
  | { type: "protect_all" }
  | { type: "total_spend" };

const TIMEOUT_MS = 12000;

type CopilotChatValue = {
  msgs: ChatMsg[];
  busy: boolean;
  send: (text: string) => Promise<void>;
};

const CopilotChatContext = createContext<CopilotChatValue | null>(null);

function wantsSpend(lower: string) {
  return (
    lower.includes("total spend") ||
    lower.includes("overall spend") ||
    lower.includes("how much") ||
    lower.includes("sum spend") ||
    (lower.includes("spend") && (lower.includes("total") || lower.includes("overall") || lower.includes("all")))
  );
}

export function CopilotChatProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const {
    selection,
    fleet,
    agents,
    purchases,
    connectors,
    openProtectModal,
    setMapView,
    select,
    confirmProtectChange,
    setCopilotMode,
  } = useBo();
  const [msgs, setMsgs] = useState<ChatMsg[]>([
    {
      role: "assistant",
      text: "Hi, I'm Leash. Ask from the bottom bar anytime: total spend, protect an agent, or open Connections.",
      provider: "gemini",
    },
  ]);
  const [busy, setBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const spendPanel = useCallback((): CopilotPanel => {
    const total = agents.reduce((s, x) => s + x.spent, 0);
    const budget = agents.reduce((s, x) => s + x.budget, 0);
    const held = purchases.filter((p) => p.status === "held").length;
    const byDept = DEPTS.map((d) => {
      const list = agents.filter((a) => a.deptId === d.id);
      const spent = list.reduce((s, a) => s + a.spent, 0);
      const bud = list.reduce((s, a) => s + a.budget, 0);
      return { label: d.name, value: `${money(spent)} / ${money(bud)}`, tone: "muted" as const };
    }).filter((r) => r.value !== "$0 / $0");
    return {
      title: "Overall spend (live BO)",
      rows: [
        { label: "Total spent", value: money(total), tone: "ok" },
        { label: "Total budget", value: money(budget) },
        { label: "Agents", value: String(agents.length) },
        { label: "Held exceptions", value: String(held), tone: held ? "warn" : "muted" },
        ...byDept,
      ],
      links: [
        { label: "Live activity", href: "/ops" },
        { label: "Budgets", href: "/mandates" },
        { label: "History", href: "/audit" },
      ],
    };
  }, [agents, purchases]);

  const runActions = useCallback(
    (actions: CopilotAction[]): { notes: string[]; panel?: CopilotPanel; links: CopilotLink[] } => {
      const notes: string[] = [];
      const links: CopilotLink[] = [];
      let panel: CopilotPanel | undefined;
      for (const a of actions) {
        if (a.type === "navigate") {
          if (a.href === "/") {
            setMapView({ level: "company" });
            select({ type: "page", name: "Home" });
          }
          router.push(a.href);
          const label =
            a.href === "/mandates"
              ? "Budgets"
              : a.href === "/connectors"
                ? "Connections"
                : a.href === "/ops"
                  ? "Live activity"
                  : a.href === "/audit"
                    ? "History"
                    : a.href === "/"
                      ? "Home"
                      : a.href;
          notes.push(`Opened ${label}.`);
          links.push({ label, href: a.href });
        }
        if (a.type === "total_spend") {
          panel = spendPanel();
          notes.push(`Live total spend: ${panel.rows[0]?.value} of ${panel.rows[1]?.value}.`);
          links.push(...panel.links);
        }
        if (a.type === "protect_all") {
          const open = agents.filter((x) => !x.protected);
          if (!open.length) notes.push("Every agent is already Protected.");
          else {
            open.forEach((x) => confirmProtectChange(x.id, true));
            notes.push(`Protected ${open.length} agent${open.length === 1 ? "" : "s"}.`);
          }
          links.push({ label: "Budgets", href: "/mandates" }, { label: "Home map", href: "/" });
        }
        if (a.type === "open_protect") {
          const target =
            (a.agentId && agents.find((x) => x.id === a.agentId)) ||
            (selection.type === "agent" ? agents.find((x) => x.id === selection.id) : undefined) ||
            agents.find((x) => (a.intent === "protect" ? !x.protected : x.protected));
          if (target) {
            openProtectModal(target.id, a.intent);
            notes.push(`Opened ${a.intent === "protect" ? "Protect" : "Unprotect"} for ${target.name}.`);
            links.push({ label: "Live activity", href: "/ops" }, { label: "Budgets", href: "/mandates" });
          } else notes.push("No matching agent. Pick one on the map first.");
        }
      }
      return { notes, panel, links };
    },
    [agents, selection, router, setMapView, select, confirmProtectChange, openProtectModal, spendPanel],
  );

  const boSnapshot = useCallback(() => {
    const total = agents.reduce((s, x) => s + x.spent, 0);
    const budget = agents.reduce((s, x) => s + x.budget, 0);
    const held = purchases.filter((p) => p.status === "held").length;
    const unprotected = agents.filter((a) => !a.protected).map((a) => a.name);
    const connected = connectors.filter((c) => c.status === "connected").length;
    return {
      totalSpent: total,
      totalBudget: budget,
      agentCount: agents.length,
      heldExceptions: held,
      unprotectedAgents: unprotected,
      connectorsConnected: connected,
      agents: agents.map((n) => ({
        id: n.id,
        name: n.name,
        dept: n.deptId,
        protected: n.protected,
        spent: n.spent,
        budget: n.budget,
        status: n.status,
      })),
      recentPurchases: purchases.slice(0, 12).map((p) => ({
        id: p.id,
        agentId: p.agentId,
        merchant: p.merchant,
        amount: p.amount,
        status: p.status,
      })),
    };
  }, [agents, purchases, connectors]);

  const send = useCallback(
    async (text: string) => {
      const message = text.trim();
      if (!message || busy) return;
      // Open Revnu sheet (not right rail) when sending from collapsed pill
      setCopilotMode((m) => (m === "fullscreen" ? m : "docked"));
      setMsgs((m) => [...m, { role: "user", text: message }]);
      setBusy(true);
      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;
      const lower = message.toLowerCase();

      // Spend questions: answer from live BO immediately (never wait on Gemini timeout)
      if (wantsSpend(lower)) {
        const panel = spendPanel();
        setMsgs((m) => [
          ...m,
          {
            role: "assistant",
            text: `Overall spend across the BO is ${panel.rows[0]?.value} of ${panel.rows[1]?.value} budget.`,
            provider: "local",
            panel,
          },
        ]);
        setBusy(false);
        return;
      }

      const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
      try {
        const snapshot = boSnapshot();
        const fleetSummary = snapshot.agents
          .map((n) => `${n.name}: protected=${n.protected} spent=${n.spent}/${n.budget} dept=${n.dept}`)
          .join("; ");
        const res = await fetch("/api/copilot", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            message,
            selection,
            fleetSummary,
            boSnapshot: snapshot,
          }),
          signal: ac.signal,
        });
        const json = (await res.json()) as {
          text?: string;
          provider?: string;
          error?: string;
          actions?: CopilotAction[];
          links?: CopilotLink[];
        };
        const { notes, panel, links } = runActions(json.actions ?? []);
        const mergedLinks = [...(json.links ?? []), ...links];
        const uniq = mergedLinks.filter(
          (l, i, arr) => arr.findIndex((x) => x.href === l.href && x.label === l.label) === i,
        );
        const finalPanel: CopilotPanel | undefined =
          panel ??
          (uniq.length
            ? {
                title: "In-app links",
                rows: notes.map((n) => ({ label: "Result", value: n })),
                links: uniq,
              }
            : undefined);
        const body = [json.text || json.error || "No reply", notes.length ? `\n\n${notes.join(" ")}` : ""]
          .join("")
          .trim()
          .replace(/[—–]/g, ",");
        setMsgs((m) => [
          ...m,
          { role: "assistant", text: body, provider: json.provider || "gemini", panel: finalPanel },
        ]);
      } catch (e) {
        const aborted = e instanceof DOMException && e.name === "AbortError";
        const local: CopilotAction[] = [];
        if (lower.includes("protect all") || lower.includes("protect every")) local.push({ type: "protect_all" });
        if (lower.includes("unprotect")) local.push({ type: "open_protect", intent: "unprotect" });
        else if (/\bprotect\b/.test(lower)) local.push({ type: "open_protect", intent: "protect" });
        if (lower.includes("all agents") || lower.includes("budgets")) local.push({ type: "navigate", href: "/mandates" });
        if (lower.includes("connection")) local.push({ type: "navigate", href: "/connectors" });
        if (lower.includes("history") || lower.includes("audit")) local.push({ type: "navigate", href: "/audit" });
        if (lower.includes("live activity") || lower.includes("ops")) local.push({ type: "navigate", href: "/ops" });
        const { notes, panel, links } = runActions(local);
        setMsgs((m) => [
          ...m,
          {
            role: "assistant",
            text:
              (aborted
                ? "Timed out. Used live BO data instead."
                : e instanceof Error
                  ? e.message
                  : "Copilot failed") + (notes.length ? `\n\n${notes.join(" ")}` : ""),
            provider: aborted ? "local" : "demo",
            panel:
              panel ??
              (links.length
                ? { title: "In-app links", rows: notes.map((n) => ({ label: "Result", value: n })), links }
                : undefined),
          },
        ]);
      } finally {
        clearTimeout(timer);
        setBusy(false);
      }
    },
    [busy, selection, runActions, setCopilotMode, spendPanel, boSnapshot],
  );

  const value = useMemo(() => ({ msgs, busy, send }), [msgs, busy, send]);
  return <CopilotChatContext.Provider value={value}>{children}</CopilotChatContext.Provider>;
}

export function useCopilotChat() {
  const ctx = useContext(CopilotChatContext);
  if (!ctx) throw new Error("useCopilotChat must be used within CopilotChatProvider");
  return ctx;
}
