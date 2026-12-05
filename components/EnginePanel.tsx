"use client";

import { useEffect, useState } from "react";
import { useBo } from "@/components/shell/BoContext";

type Scenario = { key: string; title: string; agentId: string; task: string; budget: number };
type Run = { key: string; state: "running" | "done" | "failed"; mode: string; note?: string };

/** Short button labels for agents/scenarios.ts. */
const LABEL: Record<string, string> = {
  procure: "1 · Normal SaaS buy",
  scam: "2 · Lookalike + injection",
  hotel: "3 · Over-budget hotel",
  sister: "4 · Sister scam (memory)",
  retry: "5 · Duplicate retry",
  split: "6 · Split purchase",
};

/**
 * Demo control strip: shows the real risk engine's connection and runs the
 * scenario agents against it, so their requests land in Needs you live.
 */
export default function EnginePanel() {
  const { engine } = useBo();
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [live, setLive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    let stop = false;
    async function load() {
      try {
        const r = await fetch("/api/demo/run", { cache: "no-store" });
        const j = await r.json();
        if (!stop && r.ok) {
          setScenarios(j.scenarios);
          setRuns(j.runs);
        }
      } catch {
        /* engine offline: shown below */
      }
    }
    load();
    const t = setInterval(load, 1500);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, []);

  async function post(url: string, body: unknown) {
    setError(null);
    const r = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!r.ok) {
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      setError(j.error || `HTTP ${r.status}`);
    }
  }

  const runOf = (k: string) => runs.find((r) => r.key === k);
  const frozen = engine.agents.filter((a) => a.status === "frozen");

  return (
    <section className="rounded-[14px] bg-white p-3 shadow-sm ring-1 ring-[var(--leash-border)]">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`h-2 w-2 rounded-full ${engine.online ? "live-dot bg-[var(--leash-ok)]" : "bg-rose-500"}`}
        />
        <span className="text-xs font-semibold text-[var(--leash-navy)]">
          {engine.online ? "Leash risk engine connected" : "Risk engine offline"}
        </span>
        {!engine.online && engine.lastError && (
          <span className="truncate text-[11px] text-rose-700">{engine.lastError}</span>
        )}
        {frozen.length > 0 && (
          <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
            Frozen: {frozen.map((a) => a.name).join(", ")}
          </span>
        )}
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="ml-auto text-[11px] font-medium text-[var(--leash-muted)] hover:text-[var(--leash-navy)]"
        >
          {open ? "Hide demo agents" : "Demo agents"}
        </button>
      </div>

      {open && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {scenarios.map((s) => {
            const run = runOf(s.key);
            const running = run?.state === "running";
            return (
              <button
                key={s.key}
                type="button"
                disabled={running || !engine.online}
                title={`${s.title}\nMandate: "${s.task}" · budget $${s.budget}`}
                onClick={() => post("/api/demo/run", { scenario: s.key, live })}
                className={`rounded-[9px] px-2.5 py-1.5 text-[11px] font-semibold ring-1 transition-colors disabled:opacity-60 ${
                  running
                    ? "bg-amber-50 text-amber-800 ring-amber-200"
                    : run?.state === "failed"
                      ? "bg-rose-50 text-rose-700 ring-rose-200"
                      : "bg-[var(--leash-canvas)] text-[var(--leash-navy)] ring-[var(--leash-border)] hover:ring-[var(--leash-blue)]"
                }`}
              >
                {running ? "Running… " : ""}
                {LABEL[s.key] ?? s.title}
              </button>
            );
          })}
          <label className="ml-1 flex items-center gap-1.5 text-[11px] text-[var(--leash-muted)]">
            <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} />
            Live LLM agent
          </label>
          <button
            type="button"
            onClick={() => {
              if (confirm("Reset the engine's demo data (requests, agents, memory)?")) post("/api/reset", {});
            }}
            className="ml-auto rounded-[9px] px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50"
          >
            Reset engine
          </button>
        </div>
      )}
      {error && <p className="mt-2 text-[11px] text-rose-700">{error}</p>}
      {runs.some((r) => r.state === "failed") && (
        <p className="mt-2 text-[11px] text-rose-700">
          {runs
            .filter((r) => r.state === "failed")
            .map((r) => `${r.key}: ${r.note}`)
            .join(" · ")}
        </p>
      )}
    </section>
  );
}
