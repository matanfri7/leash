"use client";

import { useRef, useState } from "react";
import { useBo } from "./BoContext";

type Msg = { role: "user" | "assistant"; text: string; provider?: string };

export default function CopilotPane() {
  const { selection, fleet, copilotMode, setCopilotMode } = useBo();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([
    {
      role: "assistant",
      text: "I’m your Leash co-pilot. Select an agent on the map, or ask me to set harnesses up / run a spend test.",
      provider: "demo",
    },
  ]);
  const endRef = useRef<HTMLDivElement>(null);

  if (copilotMode === "hidden") return null;

  async function send(text?: string) {
    const message = (text ?? input).trim();
    if (!message || busy) return;
    setInput("");
    setMsgs((m) => [...m, { role: "user", text: message }]);
    setBusy(true);
    try {
      const fleetSummary = fleet
        .filter((n) => n.id !== "hub")
        .map((n) => `${n.name}(${n.dept}): harness=${n.harnessOn ? "on" : "off"} budget=${n.budget} spent=${n.spent}`)
        .join("; ");
      const res = await fetch("/api/copilot", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message, selection, fleetSummary }),
      });
      const json = (await res.json()) as { text?: string; provider?: string; error?: string };
      setMsgs((m) => [
        ...m,
        {
          role: "assistant",
          text: json.text || json.error || "No reply",
          provider: json.provider,
        },
      ]);
    } catch (e) {
      setMsgs((m) => [
        ...m,
        { role: "assistant", text: e instanceof Error ? e.message : "Copilot failed", provider: "demo" },
      ]);
    } finally {
      setBusy(false);
      queueMicrotask(() => endRef.current?.scrollIntoView({ behavior: "smooth" }));
    }
  }

  const watching =
    selection.type === "agent"
      ? `Watching ${selection.name}`
      : selection.type === "connector"
        ? `Watching ${selection.name}`
        : selection.type === "page"
          ? selection.name
          : "Ready";

  return (
    <aside
      className={`flex h-full min-h-0 flex-col border-l border-[var(--leash-border)] bg-[#0C1016] ${
        copilotMode === "fullscreen" ? "w-full" : "w-[360px] shrink-0"
      }`}
    >
      <header className="flex items-center gap-2 border-b border-[var(--leash-border)] px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-slate-100">Co-pilot</div>
          <div className="truncate text-[11px] text-slate-500">{watching}</div>
        </div>
        <button
          type="button"
          className="rounded px-2 py-1 text-[11px] text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          onClick={() => setCopilotMode(copilotMode === "fullscreen" ? "docked" : "fullscreen")}
        >
          {copilotMode === "fullscreen" ? "Dock" : "Expand"}
        </button>
        <button
          type="button"
          className="rounded px-2 py-1 text-[11px] text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          onClick={() => setCopilotMode("hidden")}
        >
          Hide
        </button>
      </header>

      <div className="flex flex-wrap gap-1.5 border-b border-[var(--leash-border)] px-3 py-2">
        {[
          "Set this up for me",
          "Run a scam test",
          "Which harnesses are off?",
        ].map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => send(q)}
            className="rounded-full border border-[var(--leash-border)] px-2.5 py-1 text-[11px] text-slate-300 hover:border-emerald-700/50 hover:text-emerald-200"
          >
            {q}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {msgs.map((m, i) => (
          <div
            key={i}
            className={`max-w-[95%] rounded-lg px-3 py-2 text-sm leading-relaxed whitespace-pre-wrap ${
              m.role === "user"
                ? "ml-auto bg-[#1A2330] text-slate-100"
                : "bg-[#121820] text-slate-200 ring-1 ring-[var(--leash-border)]"
            }`}
          >
            {m.text}
            {m.role === "assistant" && m.provider && (
              <div className="mt-1 font-mono text-[10px] text-slate-600">{m.provider}</div>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <form
        className="border-t border-[var(--leash-border)] p-3"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <div className="flex gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask Leash…"
            className="min-w-0 flex-1 rounded-lg border border-[var(--leash-border)] bg-[#0A0D12] px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-700/60"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[var(--leash-accent)] px-3 py-2 text-sm font-semibold text-[#0A0D12] disabled:opacity-50"
          >
            {busy ? "…" : "Send"}
          </button>
        </div>
      </form>
    </aside>
  );
}
