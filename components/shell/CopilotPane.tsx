"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useBo } from "./BoContext";
import { money } from "@/components/ui";

type Msg = { role: "user" | "assistant"; text: string; provider?: string };

type CopilotAction =
  | { type: "navigate"; href: string }
  | { type: "open_protect"; agentId?: string; intent: "protect" | "unprotect" }
  | { type: "protect_all" }
  | { type: "total_spend" };

const TIMEOUT_MS = 25000;

export default function CopilotPane() {
  const router = useRouter();
  const {
    selection,
    fleet,
    agents,
    copilotMode,
    setCopilotMode,
    openProtectModal,
    setMapView,
    select,
    confirmProtectChange,
  } = useBo();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([
    {
      role: "assistant",
      text: "Hi — I’m Leash. Enter a department, ask for total spend, or Protect an agent. Replies time out cleanly — no endless wait.",
      provider: "gemini",
    },
  ]);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [msgs, busy]);

  useEffect(() => {
    if (copilotMode !== "hidden") inputRef.current?.focus();
  }, [copilotMode, selection]);

  function runActions(actions: CopilotAction[]): string[] {
    const notes: string[] = [];
    for (const a of actions) {
      if (a.type === "navigate") {
        if (a.href === "/") {
          setMapView({ level: "company" });
          select({ type: "page", name: "Home" });
        }
        router.push(a.href);
        notes.push(`Opened ${a.href === "/mandates" ? "Budgets" : a.href === "/connectors" ? "Connections" : a.href}.`);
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
          notes.push(`Opened ${a.intent === "protect" ? "Protect" : "Unprotect"} confirm for ${target.name}.`);
        } else {
          notes.push("No matching agent — click one on the map first.");
        }
      }
    }
    return notes;
  }

  async function send(text?: string) {
    const message = (text ?? input).trim();
    if (!message || busy) return;
    setInput("");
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
            `${n.name}: protected=${n.protected} spent=${n.spent}/${n.budget} dept=${n.deptId} platform=${n.platform}`,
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
      // Still try local tool intents if Gemini timed out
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
              ? "Gemini took too long — I stopped Thinking and ran what I could locally."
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
  }

  if (copilotMode === "hidden") return null;

  const watching =
    selection.type === "agent" || selection.type === "dept" || selection.type === "connector"
      ? selection.name
      : "Ready when you are";

  return (
    <div
      className={`flex min-h-0 flex-col bg-white ${
        copilotMode === "fullscreen"
          ? "fixed inset-0 z-50"
          : "h-full w-[380px] shrink-0 border-l border-[var(--leash-border)]"
      }`}
    >
      <header className="flex items-center gap-2 border-b border-[var(--leash-border)] px-4 py-3">
        <div className="grid h-8 w-8 place-items-center rounded-full bg-[var(--leash-blue-soft)] text-sm">✦</div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-[var(--leash-navy)]">Leash AI</div>
          <div className="truncate text-[11px] text-[var(--leash-muted)]">{watching}</div>
        </div>
        <button
          type="button"
          className="rounded-[9px] px-2.5 py-1.5 text-xs font-medium text-[var(--leash-navy)] hover:bg-[var(--leash-canvas)]"
          onClick={(e) => {
            e.preventDefault();
            setCopilotMode((m) => (m === "fullscreen" ? "docked" : "fullscreen"));
          }}
        >
          {copilotMode === "fullscreen" ? "Dock" : "Expand"}
        </button>
        <button
          type="button"
          className="rounded-[9px] px-2.5 py-1.5 text-xs font-medium text-[var(--leash-muted)] hover:bg-[var(--leash-canvas)]"
          onClick={(e) => {
            e.preventDefault();
            setCopilotMode("hidden");
          }}
        >
          Hide
        </button>
      </header>

      <div className="flex flex-wrap gap-1.5 border-b border-[var(--leash-border)] px-3 py-2">
        {["Total spend", "Protect all", "Show all agents", "What’s unprotected?"].map((q) => (
          <button
            key={q}
            type="button"
            disabled={busy}
            onClick={() => void send(q)}
            className="rounded-full border border-[var(--leash-border)] bg-white px-2.5 py-1 text-[11px] text-[var(--leash-navy)] hover:border-[var(--leash-blue)] disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-[var(--leash-canvas)] px-4 py-4">
        {msgs.map((m, i) => (
          <div
            key={i}
            className={`max-w-[92%] rounded-[12px] px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap shadow-sm ${
              m.role === "user"
                ? "ml-auto bg-[var(--leash-blue)] text-white"
                : "bg-white text-[var(--leash-navy)] ring-1 ring-[var(--leash-border)]"
            }`}
          >
            {m.text}
            {m.role === "assistant" && m.provider && (
              <div className="mt-1.5 text-[10px] uppercase tracking-wide text-[var(--leash-muted)]">{m.provider}</div>
            )}
          </div>
        ))}
        {busy && (
          <div className="flex items-center gap-2 text-xs text-[var(--leash-muted)]">
            <span className="live-dot h-1.5 w-1.5 rounded-full bg-[var(--leash-blue)]" />
            Thinking… <span className="text-[10px]">(max {TIMEOUT_MS / 1000}s)</span>
          </div>
        )}
      </div>

      <form
        className="border-t border-[var(--leash-border)] bg-white p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <div className="flex items-center gap-2 rounded-full border border-[var(--leash-border)] bg-[var(--leash-canvas)] px-3 py-2 shadow-sm focus-within:border-[var(--leash-blue)]">
          <span className="text-[var(--leash-muted)]" aria-hidden>
            ⌗
          </span>
          <input
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Message Leash…"
            disabled={busy}
            className="min-w-0 flex-1 bg-transparent text-sm text-[var(--leash-navy)] outline-none placeholder:text-[var(--leash-muted)] disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            className="grid h-8 w-8 place-items-center rounded-full bg-[var(--leash-navy)] text-white disabled:opacity-40"
            aria-label="Send"
          >
            ↑
          </button>
        </div>
      </form>
    </div>
  );
}

export function FloatingComposer() {
  const { copilotMode, setCopilotMode } = useBo();
  if (copilotMode !== "hidden") return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center px-4">
      <button
        type="button"
        onClick={() => setCopilotMode("docked")}
        className="pointer-events-auto flex w-full max-w-xl items-center gap-3 rounded-full border border-[var(--leash-border)] bg-white px-4 py-3 text-left shadow-[0_8px_30px_rgba(20,38,83,0.12)]"
      >
        <span className="text-[var(--leash-muted)]">✦</span>
        <span className="flex-1 text-sm text-[var(--leash-muted)]">Message Leash…</span>
        <span className="grid h-8 w-8 place-items-center rounded-full bg-[var(--leash-navy)] text-white">↑</span>
      </button>
    </div>
  );
}
