"use client";

import { useEffect, useMemo, useState } from "react";
import type { PaymentRequest } from "@/lib/types";
import { money, StatusBadge, timeOf } from "@/components/ui";
import { useBo } from "@/components/shell/BoContext";

export default function AuditPage() {
  const { purchases, agents } = useBo();
  const [apiRequests, setApiRequests] = useState<PaymentRequest[]>([]);
  const [apiNames, setApiNames] = useState<Record<string, string>>({});

  useEffect(() => {
    let stop = false;
    async function tick() {
      try {
        const res = await fetch("/api/feed", { cache: "no-store" });
        const json = await res.json();
        if (!res.ok || stop) return;
        const data = json as { requests: PaymentRequest[]; agents: Array<{ _id: string; name: string }> };
        setApiRequests(data.requests);
        setApiNames(Object.fromEntries(data.agents.map((a) => [a._id, a.name])));
      } catch {
        /* demo registry still drives the list */
      }
    }
    tick();
    const t = setInterval(tick, 2000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, []);

  const rows = useMemo(() => {
    const demo = purchases.map((p) => {
      const agent = agents.find((a) => a.id === p.agentId);
      return {
        id: p.id,
        at: p.at,
        agentName: agent?.name ?? p.agentId,
        merchant: p.merchant,
        amount: p.amount,
        status:
          p.status === "approved"
            ? ("approved" as const)
            : p.status === "held"
              ? ("pending_review" as const)
              : ("declined" as const),
        source: "demo" as const,
      };
    });
    const api = apiRequests.map((r) => ({
      id: r._id,
      at: new Date(r.createdAt).getTime(),
      agentName: apiNames[r.agentId] ?? r.agentId,
      merchant: r.merchant.name,
      amount: r.amount,
      status: r.status,
      source: "api" as const,
    }));
    // Prefer live demo registry; merge unique API rows that aren't already mirrored
    const seen = new Set(demo.map((d) => `${d.agentName}|${d.merchant}|${d.amount}|${d.status}`));
    const extras = api.filter((a) => !seen.has(`${a.agentName}|${a.merchant}|${a.amount}|${a.status}`));
    return [...demo, ...extras].sort((a, b) => b.at - a.at);
  }, [purchases, agents, apiRequests, apiNames]);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-6 pb-28">
      <header>
        <h1 className="text-3xl font-bold text-[var(--leash-navy)]">History</h1>
        <p className="mt-1 text-sm text-[var(--leash-muted)]">
          Every decision, in order. Updates live as agents spend.
        </p>
      </header>
      <div className="overflow-hidden rounded-[12px] bg-white shadow-sm ring-1 ring-[var(--leash-border)]">
        {!rows.length && (
          <p className="p-8 text-center text-sm text-[var(--leash-muted)]">
            No decisions yet. Spend ticks and held exceptions appear here as they land.
          </p>
        )}
        <ul className="divide-y divide-[var(--leash-border)]">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-4 py-3 text-sm">
              <span className="font-mono text-[11px] text-[var(--leash-muted)]">{timeOf(r.at)}</span>
              <span className="min-w-0 flex-1 truncate text-[var(--leash-navy)]">
                {r.agentName} → {r.merchant}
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
