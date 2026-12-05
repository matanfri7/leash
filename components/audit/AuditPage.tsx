"use client";

import { useEffect, useState } from "react";
import type { PaymentRequest } from "@/lib/types";
import { money, StatusBadge, timeOf } from "@/components/ui";

type FeedLite = {
  requests: PaymentRequest[];
  agents: Array<{ _id: string; name: string }>;
};

export default function AuditPage() {
  const [requests, setRequests] = useState<PaymentRequest[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stop = false;
    async function tick() {
      try {
        const res = await fetch("/api/feed", { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
        if (stop) return;
        const data = json as FeedLite;
        setRequests(data.requests);
        setNames(Object.fromEntries(data.agents.map((a) => [a._id, a.name])));
        setError(null);
      } catch (e) {
        if (!stop) setError(e instanceof Error ? e.message : String(e));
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
    <div className="mx-auto w-full max-w-5xl space-y-6 p-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Audit</h1>
        <p className="mt-1 text-sm text-slate-400">
          Append-only decision log for Monk SOC2 — who/what decided, score, merchant, amount. Traceable like every
          Julia/Ryan playbook action.
        </p>
      </header>

      {error && (
        <p className="rounded-lg border border-amber-800 bg-amber-950/40 px-3 py-2 text-sm text-amber-200">
          {error}
        </p>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950/70">
        {!requests.length && (
          <p className="p-8 text-center text-sm text-slate-500">No decisions yet. Run the demo agents.</p>
        )}
        <ul className="divide-y divide-slate-800/80">
          {requests.map((r) => (
            <li key={r._id} className="grid grid-cols-[72px_1fr_auto_auto_auto] items-center gap-3 px-4 py-3 text-sm">
              <span className="font-mono text-xs text-slate-500">{timeOf(r.createdAt)}</span>
              <div className="min-w-0">
                <div className="truncate font-medium text-slate-100">
                  {names[r.agentId] ?? r.agentId} → {r.merchant.name}
                </div>
                <div className="truncate font-mono text-[11px] text-slate-500">
                  {r.merchant.domain} · decided by {r.decidedBy ?? "pending"} · score {r.risk.score}
                </div>
              </div>
              <span className="font-mono">{money(r.amount)}</span>
              <StatusBadge status={r.status} />
              <span className="hidden font-mono text-[10px] text-slate-600 sm:inline">{r._id.slice(0, 8)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
