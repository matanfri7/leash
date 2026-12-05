"use client";

import { useEffect, useRef, useState } from "react";
import { useBo } from "./BoContext";

type Msg = { role: "user" | "assistant"; text: string; provider?: string };

export default function CopilotPane() {
  const { selection, fleet, copilotMode, setCopilotMode } = useBo();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([
    {
      role: "assistant",
      text: "Hi — I’m Leash. Click a budget on the map or ask me to protect agents and run a spend test.",
      provider: "demo",
    },
  ]);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [msgs, busy]);

  useEffect(() => {
    if (copilotMode !== "hidden") inputRef.current?.focus();
  }, [copilotMode, selection]);

  async function send(text?: string) {
    const message = (text ?? input).trim();
    if (!message || busy) return;
    setInput("");
    setMsgs((m) => [...m, { role: "user", text: message }]);
    setBusy(true);
    try {
      const fleetSummary = fleet
        .filter((n) => n.kind !== "hub")
        .map(
          (n) =>
            `${n.name}: protected=${n.protected} spent=${n.spent}/${n.budget} dept=${n.dept}`,
        )
        .join("; ");
      const res = await fetch("/api/copilot", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message, selection, fleetSummary }),
      });
      const json = (await res.json()) as { text?: string; provider?: string; error?: string };
      setMsgs((m) => [
        ...m,
        { role: "assistant", text: json.text || json.error || "No reply", provider: json.provider },
      ]);
    } catch (e) {
      setMsgs((m) => [
        ...m,
        { role: "assistant", text: e instanceof Error ? e.message : "Copilot failed", provider: "demo" },
      ]);
    } finally {
      setBusy(false);
    }
  }

  if (copilotMode === "hidden") return null;

  const watching =
    selection.type === "agent"
      ? selection.name
      : selection.type === "connector"
        ? selection.name
        : "Ready when you are";

  const panel = (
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
            e.stopPropagation();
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
            e.stopPropagation();
            setCopilotMode("hidden");
          }}
        >
          Hide
        </button>
      </header>

      <div className="flex flex-wrap gap-1.5 border-b border-[var(--leash-border)] px-3 py-2">
        {["Protect every budget", "Run a scam test", "What’s unprotected?"].map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => send(q)}
            className="rounded-full border border-[var(--leash-border)] bg-white px-2.5 py-1 text-[11px] text-[var(--leash-navy)] hover:border-[var(--leash-blue)] hover:text-[var(--leash-blue)]"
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
        {busy && <div className="text-xs text-[var(--leash-muted)]">Thinking…</div>}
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
            className="min-w-0 flex-1 bg-transparent text-sm text-[var(--leash-navy)] outline-none placeholder:text-[var(--leash-muted)]"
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

  return panel;
}

/** Revnu-style floating composer when co-pilot is hidden */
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
