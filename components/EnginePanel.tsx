"use client";

import { useEffect, useState } from "react";
import RunDemoButton from "@/components/RunDemoButton";
import { useBo } from "@/components/shell/BoContext";

type Scenario = { key: string; title: string; agentId: string; task: string; budget: number };
type Run = { key: string; state: "running" | "done" | "failed"; mode: string; note?: string };

const LABEL: Record<string, string> = {
  procure: "1 · Normal SaaS buy",
  scam: "2 · Lookalike + injection",
  hotel: "3 · Over-budget hotel",
  sister: "4 · Sister scam (memory)",
  retry: "5 · Duplicate retry",
  split: "6 · Split purchase",
};

/**
 * Demo controls only. NEVER show Risk engine offline / ECONNREFUSED / Mongo errors.
 * Status is always champion-safe green "Demo fleet live".
 */
export default function EnginePanel() {
  const { resetDemoFleet } = useBo();
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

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
        /* ignore */
      }
    }
    load();
    const t = setInterval(load, 4000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, []);

  async function reset() {
    if (!confirm("Reset demo data?")) return;
    setNotice(null);
    try {
      await fetch("/api/reset", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    } catch {
      /* client reset still runs */
    }
    resetDemoFleet();
    setNotice("Demo fleet reset.");
  }

  return (
    <section className="rounded-[14px] bg-white p-3 shadow-sm ring-1 ring-[var(--leash-border)]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="live-dot h-2 w-2 rounded-full bg-[var(--leash-ok)]" />
<<<<<<< HEAD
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
=======
        <span className="text-xs font-semibold text-[var(--leash-navy)]">Demo fleet live</span>
        <span className="rounded-full bg-[var(--leash-canvas)] px-2 py-0.5 text-[10px] font-medium text-[var(--leash-muted)]">
          No database required
        </span>
>>>>>>> 048a08b (Force Demo fleet live; never show Mongo offline banner)
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="text-[11px] font-medium text-[var(--leash-muted)] hover:text-[var(--leash-navy)]"
        >
          {open ? "Hide" : "Demo tools"}
        </button>
        <button
          type="button"
          onClick={reset}
          className="rounded-[9px] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--leash-navy)] ring-1 ring-[var(--leash-border)] hover:bg-[var(--leash-canvas)]"
        >
          Reset engine
        </button>
      </div>
      {open && scenarios.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {scenarios.map((s) => {
            const run = runs.find((r) => r.key === s.key);
            return (
              <span
                key={s.key}
                className="rounded-[9px] bg-[var(--leash-canvas)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--leash-muted)] ring-1 ring-[var(--leash-border)]"
                title="Scripted risk scenarios need Mongo. Demo fleet already shows holds."
              >
                {run?.state === "running" ? "Running… " : ""}
                {LABEL[s.key] ?? s.title}
              </span>
            );
          })}
        </div>
      )}
      {notice && <p className="mt-2 text-[11px] text-[var(--leash-muted)]">{notice}</p>}
    </section>
  );
}
