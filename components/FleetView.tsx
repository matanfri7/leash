"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { FleetView as FleetViewData } from "@/lib/analytics";
import { money, timeOf } from "./ui";

/** Fleet view: spend per agent / department / merchant, quarantined merchants, drift warnings. */
export function FleetView({ tick }: { tick: number }) {
  const [d, setD] = useState<FleetViewData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let stop = false;
    fetch("/api/fleet", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (stop) return;
        if (j.error) setErr(j.error);
        else {
          setD(j);
          setErr(null);
        }
      })
      .catch((e) => !stop && setErr(String(e)));
    return () => {
      stop = true;
    };
  }, [tick]);

  if (err) return <p className="text-sm text-red-300">Fleet view unavailable: {err}</p>;
  if (!d) return <p className="text-sm text-slate-400">Loading fleet view…</p>;
  const maxAgent = Math.max(1, ...d.perAgent.map((a) => a.spend));
  const maxMerchant = Math.max(1, ...d.perMerchant.map((m) => m.spend));
  const drifting = d.perAgent.filter((a) => a.drifting);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {(d.quarantined.length > 0 || drifting.length > 0) && (
        <div className="space-y-2 lg:col-span-2">
          {d.quarantined.map((q) => (
            <div key={q._id} className="flex items-center gap-3 rounded-xl border border-red-700 bg-red-950/40 px-4 py-2 text-sm">
              <span className="rounded bg-red-600 px-2 py-0.5 text-[11px] font-black tracking-wider text-white">QUARANTINED</span>
              <span className="font-mono font-semibold">{q._id}</span>
              <span className="flex-1 truncate text-red-200">{q.reason}</span>
              <span className="font-mono text-xs text-red-300/70">{timeOf(q.at)}</span>
              {q.requestId && (
                <Link href={`/requests/${q.requestId}`} className="text-xs text-red-200 underline">
                  why
                </Link>
              )}
            </div>
          ))}
          {drifting.map((a) => (
            <div key={a.agentId} className="flex items-center gap-3 rounded-xl border border-amber-700/70 bg-amber-950/30 px-4 py-2 text-sm">
              <span className="rounded bg-amber-500 px-2 py-0.5 text-[11px] font-black tracking-wider text-slate-950">SPEND DRIFT</span>
              <span className="font-semibold">{a.name}</span>
              <span className="text-amber-200">is spending {a.driftRatio}× its 30-day daily rate over the last 7 days</span>
            </div>
          ))}
        </div>
      )}

      <Panel title="Spend per agent (this month)" hint="$group + drift from history">
        {d.perAgent.map((a) => (
          <div key={a.agentId} className="flex items-center gap-2 py-0.5 text-xs">
            <Link href={`/agents/${a.agentId}`} className="w-24 truncate text-slate-200 hover:underline">
              {a.name}
            </Link>
            <span className="w-12 text-slate-500">{a.departmentId}</span>
            <div className="h-2 flex-1 overflow-hidden rounded bg-slate-800">
              <div className="h-full bg-sky-500" style={{ width: `${(a.spend / maxAgent) * 100}%` }} />
            </div>
            <span className="w-16 text-right font-mono">{money(a.spend)}</span>
            <span className="w-20 text-right text-slate-500">
              {a.red > 0 && <span className="text-red-400">{a.red}🔴 </span>}
              {a.yellow > 0 && <span className="text-amber-400">{a.yellow}🟡</span>}
            </span>
            <span className={`w-14 text-right font-mono ${a.drifting ? "font-bold text-amber-300" : "text-slate-500"}`} title="7-day / 30-day daily spend">
              {a.driftRatio === null ? "–" : `${a.driftRatio}×`}
            </span>
          </div>
        ))}
      </Panel>

      <Panel title="Spend per department (this month)" hint="$lookup agents → $group">
        {d.perDepartment.map((dep) => (
          <div key={dep._id} className="py-1 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-200">{dep.name}</span>
              <span className={`font-mono ${dep.pct >= 100 ? "text-red-300" : dep.pct >= 85 ? "text-amber-300" : "text-slate-300"}`}>
                {money(dep.spent)} / {money(dep.monthlyBudget)} ({dep.pct}%)
              </span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded bg-slate-800">
              <div
                className={`h-full ${dep.pct >= 100 ? "bg-red-500" : dep.pct >= 85 ? "bg-amber-500" : "bg-emerald-500"}`}
                style={{ width: `${Math.min(100, dep.pct)}%` }}
              />
            </div>
          </div>
        ))}
      </Panel>

      <Panel title="Spend per merchant (this month)" hint="$group + $lookup merchant_status" wide>
        {!d.perMerchant.length && <p className="text-xs text-slate-500">No spend yet.</p>}
        {d.perMerchant.map((m) => (
          <div key={m.domain} className="flex items-center gap-2 py-0.5 text-xs">
            <span className="w-48 truncate font-mono text-slate-200">{m.domain}</span>
            {m.quarantined && <span className="rounded bg-red-600 px-1.5 text-[10px] font-bold text-white">QUARANTINED</span>}
            <div className="h-2 flex-1 overflow-hidden rounded bg-slate-800">
              <div className={`h-full ${m.red ? "bg-red-500" : "bg-sky-500"}`} style={{ width: `${(m.spend / maxMerchant) * 100}%` }} />
            </div>
            <span className="w-16 text-right font-mono">{money(m.spend)}</span>
            <span className="w-28 text-right text-slate-500">
              {m.requests} req · {m.agents} agent{m.agents === 1 ? "" : "s"}
            </span>
          </div>
        ))}
      </Panel>
    </div>
  );
}

function Panel({ title, hint, wide, children }: { title: string; hint: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <section className={`rounded-xl border border-slate-800 bg-slate-950/70 p-4 ${wide ? "lg:col-span-2" : ""}`}>
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
        {title} <span className="normal-case tracking-normal text-slate-600">· {hint}</span>
      </h2>
      {children}
    </section>
  );
}
