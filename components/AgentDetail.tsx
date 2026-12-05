"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { Agent, Mandate, PaymentRequest } from "@/lib/types";
import { money, ScorePill, StatusBadge, timeOf, TrustBar } from "./ui";

interface Detail {
  agent: Agent;
  mandates: Mandate[];
  requests: PaymentRequest[];
}

export default function AgentDetail() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stop = false;
    async function load() {
      try {
        const res = await fetch(`/api/agents/${id}`, { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
        if (!stop) {
          setData(json);
          setError(null);
        }
      } catch (e) {
        if (!stop) setError(e instanceof Error ? e.message : String(e));
      }
    }
    load();
    const t = setInterval(load, 2000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [id]);

  if (error) return <p className="p-8 text-rose-600">Error: {error}</p>;
  if (!data) return <p className="p-8 text-[var(--leash-muted)]">Loading…</p>;
  const { agent, mandates, requests } = data;
  const frozen = agent.status === "frozen";

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 p-6">
      <Link href="/" className="text-sm font-medium text-[var(--leash-blue)] hover:underline">
        ← Home
      </Link>
      <header className={`rounded-[12px] bg-white p-5 shadow-sm ring-1 ${frozen ? "ring-rose-300" : "ring-[var(--leash-border)]"}`}>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold text-[var(--leash-navy)]">{agent.name}</h1>
          <span className={`rounded-[9px] px-2 py-0.5 text-[11px] font-bold ${frozen ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-800"}`}>
            {frozen ? "FROZEN" : "ACTIVE"}
          </span>
        </div>
        <p className="mt-1 text-sm text-[var(--leash-muted)]">{agent.purpose}</p>
        <div className="mt-4 max-w-xs">
          <TrustBar trust={agent.trust} />
        </div>
      </header>
      <section className="rounded-[12px] bg-white p-4 shadow-sm ring-1 ring-[var(--leash-border)]">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--leash-muted)]">Budgets</h2>
        {mandates.map((m) => (
          <div key={m._id} className="text-sm text-[var(--leash-navy)]">
            {m.task}
            <div className="text-xs text-[var(--leash-muted)]">
              {money(m.spent)} / {money(m.budget)}
            </div>
          </div>
        ))}
      </section>
      <section className="rounded-[12px] bg-white p-4 shadow-sm ring-1 ring-[var(--leash-border)]">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--leash-muted)]">Requests</h2>
        {requests.map((r) => (
          <div key={r._id} className="flex items-center gap-2 border-b border-[var(--leash-border)] py-2 text-sm last:border-0">
            <span className="font-mono text-[11px] text-[var(--leash-muted)]">{timeOf(r.createdAt)}</span>
            <span className="flex-1 truncate">{r.merchant.name}</span>
            <span className="font-mono">{money(r.amount)}</span>
            <ScorePill score={r.risk.score} decision={r.risk.decision} />
            <StatusBadge status={r.status} />
          </div>
        ))}
      </section>
    </div>
  );
}
