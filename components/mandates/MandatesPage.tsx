"use client";

import { useEffect, useState } from "react";
import { money } from "@/components/ui";
import { MONK } from "@/lib/demo/monk";

type MandateRow = {
  agentId: string;
  agentName: string;
  _id: string;
  task: string;
  budget: number;
  spent: number;
  remaining: number;
};

type FeedLite = {
  agents: Array<{
    _id: string;
    name: string;
    mandates: Array<{ _id: string; task: string; budget: number; spent: number; remaining: number }>;
  }>;
};

const FALLBACK: MandateRow[] = [
  {
    agentId: "procurebot",
    agentName: "ProcureBot",
    _id: "m-procure",
    task: "Buy 5 DesignHub seats for the design team",
    budget: 400,
    spent: 0,
    remaining: 400,
  },
  {
    agentId: "travelbot",
    agentName: "TravelBot",
    _id: "m-travel",
    task: "Book cheapest economy flight NYC→SFO on Dec 12",
    budget: 500,
    spent: 0,
    remaining: 500,
  },
  {
    agentId: "travelbot-2",
    agentName: "TravelBot-2",
    _id: "m-travel2",
    task: "Book a hotel in SF for 2 nights for the offsite",
    budget: 600,
    spent: 0,
    remaining: 600,
  },
];

export default function MandatesPage() {
  const [rows, setRows] = useState<MandateRow[]>(FALLBACK);

  useEffect(() => {
    let stop = false;
    async function tick() {
      try {
        const res = await fetch("/api/feed", { cache: "no-store" });
        if (!res.ok) return;
        const json = (await res.json()) as FeedLite;
        if (stop) return;
        const next = json.agents.flatMap((a) =>
          a.mandates.map((m) => ({
            agentId: a._id,
            agentName: a.name,
            ...m,
          })),
        );
        if (next.length) setRows(next);
      } catch {
        /* keep fallback */
      }
    }
    tick();
    const t = setInterval(tick, 2000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, []);

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 p-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Playbooks</h1>
        <p className="mt-1 text-sm text-slate-400">
          Intent mandates as {MONK.company} playbooks — human-written authority, budget caps, category allowlists.
          Same spirit as collections playbooks for Julia & Ryan: deterministic limits agents cannot talk out of.
        </p>
      </header>

      <div className="overflow-hidden rounded-xl border border-[var(--monk-border)] bg-[var(--monk-panel)]">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-[var(--monk-border)] text-[11px] uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-4 py-3 font-semibold">Agent</th>
              <th className="px-4 py-3 font-semibold">Playbook / mandate</th>
              <th className="px-4 py-3 font-semibold text-right">Spent</th>
              <th className="px-4 py-3 font-semibold text-right">Budget</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--monk-border)]/80">
            {rows.map((r) => (
              <tr key={r._id} className="hover:bg-slate-900/40">
                <td className="px-4 py-3 font-medium text-slate-200">{r.agentName}</td>
                <td className="px-4 py-3">
                  <div className="text-slate-100">{r.task}</div>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-500">{r._id}</div>
                  <div className="mt-2 h-1 max-w-xs overflow-hidden rounded bg-slate-800">
                    <div
                      className="h-full bg-sky-500 transition-all"
                      style={{ width: `${Math.min(100, (r.spent / Math.max(1, r.budget)) * 100)}%` }}
                    />
                  </div>
                </td>
                <td className="px-4 py-3 text-right font-mono text-slate-300">{money(r.spent)}</td>
                <td className="px-4 py-3 text-right font-mono text-slate-300">
                  {money(r.budget)}
                  <div className="text-[11px] text-slate-500">{money(r.remaining)} left</div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-slate-500">
        Create via <code className="text-slate-400">POST /api/mandates</code> · seeded from Mongo demo
      </p>
    </div>
  );
}
