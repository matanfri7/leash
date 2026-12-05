"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useBo } from "./BoContext";
import { useCopilotChat, type CopilotPanel } from "./CopilotChat";

function ResultsPanel({ panel }: { panel: CopilotPanel }) {
  return (
    <div className="mt-2 overflow-hidden rounded-[10px] border border-[var(--leash-border)] bg-[var(--leash-canvas)]">
      <div className="border-b border-[var(--leash-border)] px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--leash-muted)]">
        {panel.title}
      </div>
      <ul className="divide-y divide-[var(--leash-border)]">
        {panel.rows.map((r, i) => (
          <li key={i} className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs">
            <span className="text-[var(--leash-muted)]">{r.label}</span>
            <span
              className={`font-mono font-semibold ${
                r.tone === "ok"
                  ? "text-[var(--leash-ok)]"
                  : r.tone === "warn"
                    ? "text-[var(--leash-warn)]"
                    : r.tone === "danger"
                      ? "text-[var(--leash-danger)]"
                      : "text-[var(--leash-navy)]"
              }`}
            >
              {r.value}
            </span>
          </li>
        ))}
      </ul>
      {panel.links.length > 0 && (
        <div className="flex flex-wrap gap-1.5 border-t border-[var(--leash-border)] px-2.5 py-2">
          {panel.links.map((l) => (
            <Link
              key={l.href + l.label}
              href={l.href}
              className="rounded-full border border-[var(--leash-border)] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[var(--leash-blue)] hover:border-[var(--leash-blue)]"
            >
              {l.label} →
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export default function CopilotPane() {
  const { selection, copilotMode, setCopilotMode } = useBo();
  const { msgs, busy, send } = useCopilotChat();
  const [input, setInput] = useState("");
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [msgs, busy]);

  if (copilotMode === "hidden") return null;

  const watching =
    selection.type === "agent" || selection.type === "dept" || selection.type === "connector"
      ? selection.name
      : "Ready when you are";

  const showInlineForm = copilotMode === "fullscreen";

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
          onClick={() => setCopilotMode((m) => (m === "fullscreen" ? "docked" : "fullscreen"))}
        >
          {copilotMode === "fullscreen" ? "Dock" : "Expand"}
        </button>
        <button
          type="button"
          className="rounded-[9px] px-2.5 py-1.5 text-xs font-medium text-[var(--leash-muted)] hover:bg-[var(--leash-canvas)]"
          onClick={() => setCopilotMode("hidden")}
        >
          Hide
        </button>
      </header>

      <div className="flex flex-wrap gap-1.5 border-b border-[var(--leash-border)] px-3 py-2">
        {["Overall spend", "Protect all", "Show all agents", "What’s unprotected?"].map((q) => (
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

      <div
        ref={listRef}
        className={`min-h-0 flex-1 space-y-3 overflow-y-auto bg-[var(--leash-canvas)] px-4 py-4 ${
          showInlineForm ? "" : "pb-28"
        }`}
      >
        {msgs.map((m, i) => (
          <div
            key={i}
            className={`max-w-[92%] rounded-[12px] px-3.5 py-2.5 text-sm leading-relaxed shadow-sm ${
              m.role === "user"
                ? "ml-auto bg-[var(--leash-blue)] text-white"
                : "bg-white text-[var(--leash-navy)] ring-1 ring-[var(--leash-border)]"
            }`}
          >
            <div className="whitespace-pre-wrap">{m.text}</div>
            {m.role === "assistant" && m.panel && <ResultsPanel panel={m.panel} />}
            {m.role === "assistant" && m.provider && (
              <div className="mt-1.5 text-[10px] uppercase tracking-wide text-[var(--leash-muted)]">{m.provider}</div>
            )}
          </div>
        ))}
        {busy && (
          <div className="flex items-center gap-2 text-xs text-[var(--leash-muted)]">
            <span className="live-dot h-1.5 w-1.5 rounded-full bg-[var(--leash-blue)]" />
            Thinking…
          </div>
        )}
      </div>

      {showInlineForm && (
        <form
          className="border-t border-[var(--leash-border)] bg-white p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void send(input).then(() => setInput(""));
          }}
        >
          <div className="flex items-center gap-2 rounded-full border border-[var(--leash-border)] bg-[var(--leash-canvas)] px-3 py-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Message Leash…"
              disabled={busy}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none"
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
      )}
    </div>
  );
}

/** Always-on Revnu-style bottom composer */
export function FloatingComposer() {
  const { copilotMode, setCopilotMode } = useBo();
  const { busy, send } = useCopilotChat();
  const [input, setInput] = useState("");

  if (copilotMode === "fullscreen") return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-5 z-40 flex justify-center px-4">
      <form
        className="pointer-events-auto w-full max-w-xl"
        onSubmit={(e) => {
          e.preventDefault();
          const t = input.trim();
          if (!t) return;
          setInput("");
          void send(t);
        }}
      >
        <div className="flex items-center gap-3 rounded-full border border-[var(--leash-border)] bg-white px-4 py-3 shadow-[0_8px_30px_rgba(20,38,83,0.14)] focus-within:border-[var(--leash-blue)]">
          <button
            type="button"
            className="text-[var(--leash-muted)]"
            aria-label="Open co-pilot"
            onClick={() => setCopilotMode("docked")}
          >
            ✦
          </button>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Message Leash…"
            disabled={busy}
            className="min-w-0 flex-1 bg-transparent text-sm text-[var(--leash-navy)] outline-none placeholder:text-[var(--leash-muted)]"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            className="grid h-9 w-9 place-items-center rounded-full bg-[var(--leash-navy)] text-white disabled:opacity-40"
            aria-label="Send"
          >
            ↑
          </button>
        </div>
      </form>
    </div>
  );
}
