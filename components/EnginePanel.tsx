"use client";

import { useEffect, useState } from "react";
import RunDemoButton from "@/components/RunDemoButton";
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
 * Demo control strip. Champion-facing copy only: never show Mongo/ECONNREFUSED.
 * Demo mode (no Mongo) still looks healthy; Reset recovers the client fleet.
 */
export default function EnginePanel() {
  const { engine, resetDemoFleet } = useBo();
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [live, setLive] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    let stop = false;
    async function load() {
      try {
        const r = await fetch("/api/demo/run", { cache: "no-store" });
        const j = await r.json();
        if (!stop && r.ok) {
          setScenarios(j.scenarios ?? []);
          setRuns(j.runs ?? []);
        }
      } catch {
        /* scenarios optional in demo */
      }
    }
    load();
    const t = setInterval(load, 2500);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, []);

  async function post(url: string, body: unknown) {
    setNotice(null);
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = (await r.json().catch(() => ({}))) as { error?: string; mode?: string; ok?: boolean };
      if (!r.ok) {
        setNotice("Could not run that demo right now. Try Reset engine, then again.");
        return j;
      }
      return j;
    } catch {
      setNotice("Could not reach the demo controls. Try Reset engine.");
      return null;
    }
  }

  const runOf = (k: string) => runs.find((r) => r.key === k);
  const frozen = engine.agents.filter((a) => a.status === "frozen");
  const demo = engine.mode !== "engine";
  const statusLabel = demo ? "Demo fleet live" : "Leash risk engine connected";

  return (
    <section className="rounded-[14px] bg-white p-3 shadow-sm ring-1 ring-[var(--leash-border)]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="live-dot h-2 w-2 rounded-full bg-[var(--leash-ok)]" />
        <span className="text-xs font-semibold text-[var(--leash-navy)]">{statusLabel}</span>
        {demo && (
          <span className="rounded-full bg-[var(--leash-canvas)] px-2 py-0.5 text-[10px] font-medium text-[var(--leash-muted)]">
            Local demo · no database required
          </span>
        )}
        {frozen.length > 0 && (
          <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
            Frozen: {frozen.map((a) => a.name).join(", ")}
          </span>
        )}
        <div className="ml-auto">
          <RunDemoButton compact />
        </div>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="text-[11px] font-medium text-[var(--leash-muted)] hover:text-[var(--leash-navy)]"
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
                disabled={running || demo}
                title={
                  demo
                    ? "Connect Mongo for scripted risk scenarios. Demo fleet already shows holds on Live activity."
                    : `${s.title}\nMandate: "${s.task}" · budget $${s.budget}`
                }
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
          {!demo && (
            <label className="ml-1 flex items-center gap-1.5 text-[11px] text-[var(--leash-muted)]">
              <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} />
              Live LLM agent
            </label>
          )}
          <button
            type="button"
            onClick={async () => {
              if (!confirm("Reset demo data (requests, agents, memory)?")) return;
              const j = await post("/api/reset", {});
              // Always refresh the client demo fleet so the map recovers cleanly
              resetDemoFleet();
              if (j?.mode === "engine") setNotice("Engine reseeded.");
              else setNotice("Demo fleet reset.");
            }}
            className="ml-auto rounded-[9px] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--leash-navy)] ring-1 ring-[var(--leash-border)] hover:bg-[var(--leash-canvas)]"
          >
            Reset engine
          </button>
        </div>
      )}
      {notice && <p className="mt-2 text-[11px] text-[var(--leash-muted)]">{notice}</p>}
    </section>
  );
}
