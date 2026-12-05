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

function ChatBody({
  listRef,
  compact,
}: {
  listRef: React.RefObject<HTMLDivElement | null>;
  compact?: boolean;
}) {
  const { msgs, busy, send } = useCopilotChat();
  return (
    <>
      <div className={`flex flex-wrap gap-1.5 border-b border-[var(--leash-border)] px-3 py-2 ${compact ? "" : ""}`}>
        {["Overall money", "Flagged ads", "Needs you", "Approve the held"].map((q) => (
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
      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-[var(--leash-canvas)] px-4 py-3">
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
    </>
  );
}

/** Fullscreen only — docked right rail removed; Revnu pull-up owns chat */
export default function CopilotPane() {
  const { selection, copilotMode, setCopilotMode } = useBo();
  const { busy, send } = useCopilotChat();
  const [input, setInput] = useState("");
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [busy]);

  if (copilotMode !== "fullscreen") return null;

  const watching =
    selection.type === "agent" || selection.type === "dept" || selection.type === "connector"
      ? selection.name
      : "Ready when you are";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(20,38,83,0.45)] p-6">
      <div
        className="flex flex-col overflow-hidden rounded-[16px] bg-white shadow-[0_20px_60px_rgba(20,38,83,0.25)] revnu-panel-in"
        style={{ width: 760, height: 600, maxWidth: "92vw", maxHeight: "88vh" }}
      >
        <header className="flex items-center gap-2 border-b border-[var(--leash-border)] px-4 py-3">
          <div className="grid h-8 w-8 place-items-center rounded-full bg-[var(--leash-blue-soft)] text-sm">✦</div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--leash-navy)]">
              Leash AI
              <span className="live-dot h-1.5 w-1.5 rounded-full bg-[var(--leash-ok)]" />
            </div>
            <div className="truncate text-[11px] text-[var(--leash-muted)]">{watching}</div>
          </div>
          <button
            type="button"
            className="rounded-[9px] px-2.5 py-1.5 text-xs font-medium text-[var(--leash-muted)] hover:bg-[var(--leash-canvas)]"
            onClick={() => setCopilotMode("hidden")}
            aria-label="Close"
          >
            ✕
          </button>
        </header>
        <ChatBody listRef={listRef} />
        <form
          className="border-t border-[var(--leash-border)] bg-white p-3"
          onSubmit={(e) => {
            e.preventDefault();
            const t = input.trim();
            if (!t) return;
            setInput("");
            void send(t);
          }}
        >
          <div className="flex items-center gap-2 rounded-full border border-[var(--leash-border)] bg-[var(--leash-canvas)] px-3 py-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Message Leash…"
              disabled={busy}
              autoFocus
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
      </div>
      <button type="button" className="absolute inset-0 -z-10" aria-label="Close" onClick={() => setCopilotMode("hidden")} />
    </div>
  );
}

/**
 * Revnu-style bottom composer
 * - collapsed: 350×48 pill, bottom center
 * - docked/sheet: ~400×380 card above pill
 * - fullscreen: handled by CopilotPane (~760×600)
 * Click outside / minimize → pill (hidden)
 */
export function FloatingComposer() {
  const { selection, copilotMode, setCopilotMode } = useBo();
  const { busy, send, msgs } = useCopilotChat();
  const [input, setInput] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const sheetOpen = copilotMode === "docked";

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [msgs, busy, sheetOpen]);

  useEffect(() => {
    if (!sheetOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setCopilotMode("hidden");
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheetOpen, setCopilotMode]);

  if (copilotMode === "fullscreen") return null;

  const watching =
    selection.type === "agent" || selection.type === "dept" || selection.type === "connector"
      ? selection.name
      : "Ready when you are";

  function openSheet() {
    setCopilotMode("docked");
  }

  function collapse() {
    setCopilotMode("hidden");
  }

  return (
    <>
      {sheetOpen && (
        <button
          type="button"
          className="fixed inset-0 z-40 bg-[rgba(20,38,83,0.35)] revnu-scrim-in"
          aria-label="Dismiss chat"
          onClick={collapse}
        />
      )}

      <div className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex flex-col items-center px-4">
        {sheetOpen && (
          <div
            ref={wrapRef}
            className="pointer-events-auto mb-3 flex flex-col overflow-hidden rounded-[16px] border border-[var(--leash-border)] bg-white shadow-[0_16px_48px_rgba(20,38,83,0.2)] revnu-sheet-in"
            style={{ width: 400, height: 380, maxWidth: "92vw" }}
          >
            <header className="flex items-center gap-2 border-b border-[var(--leash-border)] px-3 py-2.5">
              <div className="grid h-7 w-7 place-items-center rounded-full bg-[var(--leash-blue-soft)] text-xs">✦</div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--leash-navy)]">
                  Leash
                  <span className="live-dot h-1.5 w-1.5 rounded-full bg-[var(--leash-ok)]" />
                </div>
                <div className="truncate text-[10px] text-[var(--leash-muted)]">{watching}</div>
              </div>
              <button
                type="button"
                className="rounded-[8px] px-2 py-1 text-xs text-[var(--leash-navy)] hover:bg-[var(--leash-canvas)]"
                onClick={() => setCopilotMode("fullscreen")}
                aria-label="Maximize"
                title="Maximize"
              >
                ↗
              </button>
              <button
                type="button"
                className="rounded-[8px] px-2 py-1 text-xs text-[var(--leash-muted)] hover:bg-[var(--leash-canvas)]"
                onClick={collapse}
                aria-label="Minimize"
              >
                ✕
              </button>
            </header>
            <ChatBody listRef={listRef} compact />
          </div>
        )}

        <form
          className="pointer-events-auto"
          style={{ width: 350, maxWidth: "92vw" }}
          onSubmit={(e) => {
            e.preventDefault();
            const t = input.trim();
            if (!t) return;
            setInput("");
            openSheet();
            void send(t);
          }}
        >
          <div
            className="flex items-center gap-2 rounded-full border border-[var(--leash-border)] bg-white px-3 shadow-[0_8px_30px_rgba(20,38,83,0.14)] transition-[border-color,box-shadow] duration-[250ms] ease-out focus-within:border-[var(--leash-blue)] focus-within:shadow-[0_8px_30px_rgba(31,69,230,0.2)]"
            style={{ height: 48 }}
          >
            <button
              type="button"
              className="grid h-8 w-8 shrink-0 place-items-center text-[var(--leash-muted)]"
              aria-label="Open Leash chat"
              onClick={openSheet}
            >
              ✦
            </button>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onFocus={openSheet}
              onClick={openSheet}
              placeholder="Message Leash…"
              disabled={busy}
              className="min-w-0 flex-1 bg-transparent text-sm text-[var(--leash-navy)] outline-none placeholder:text-[var(--leash-muted)]"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--leash-navy)] text-white disabled:opacity-40"
              aria-label="Send"
            >
              ↑
            </button>
          </div>
        </form>
      </div>
    </>
  );
}
