"use client";

import { useEffect, useState } from "react";
import type { PaymentRequest } from "@/lib/types";
import { money, StatusBadge, timeOf } from "@/components/ui";

export default function AuditPage() {
  const [requests, setRequests] = useState<PaymentRequest[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});

  useEffect(() => {
    let stop = false;
    async function tick() {
      try {
        const res = await fetch("/api/feed", { cache: "no-store" });
        const json = await res.json();
        if (!res.ok || stop) return;
        const data = json as { requests: PaymentRequest[]; agents: Array<{ _id: string; name: string }> };
        setRequests(data.requests);
        setNames(Object.fromEntries(data.agents.map((a) => [a._id, a.name])));
      } catch {
        /* ignore */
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
    <div className="mx-auto w-full max-w-3xl space-y-6 p-6">
      <header>
        <h1 className="text-3xl font-bold text-[var(--leash-navy)]">History</h1>
        <p className="mt-1 text-sm text-[var(--leash-muted)]">Every decision, in order.</p>
      </header>
      <div className="overflow-hidden rounded-[12px] bg-white shadow-sm ring-1 ring-[var(--leash-border)]">
        {!requests.length && <p className="p-8 text-center text-sm text-[var(--leash-muted)]">No decisions yet.</p>}
        <ul className="divide-y divide-[var(--leash-border)]">
          {requests.map((r) => (
            <li key={r._id} className="flex items-center gap-3 px-4 py-3 text-sm">
              <span className="font-mono text-[11px] text-[var(--leash-muted)]">{timeOf(r.createdAt)}</span>
              <span className="min-w-0 flex-1 truncate text-[var(--leash-navy)]">
                {names[r.agentId] ?? r.agentId} → {r.merchant.name}
              </span>
              <span className="font-mono">{money(r.amount)}</span>
              <StatusBadge status={r.status} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
