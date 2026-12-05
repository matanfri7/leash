"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { Agent, Mandate, PaymentRequest } from "@/lib/types";
import { money, ScorePill, StatusBadge, timeOf, TrustBar } from "./ui";
import { useBo } from "@/components/shell/BoContext";
import { demoPurchasesForBeId, INITIAL_AGENTS, type Purchase } from "@/lib/demo/fleet";

interface Detail {
  agent: Agent;
  mandates: Mandate[];
  requests: PaymentRequest[];
}

function purchaseToRequest(p: Purchase, agentId: string): PaymentRequest {
  const decision =
    p.status === "approved" ? "approve" : p.status === "held" ? "review" : "decline";
  const status =
    p.status === "approved"
      ? "approved"
      : p.status === "held"
        ? "pending_review"
        : "declined";
  return {
    _id: p.id,
    agentId,
    mandateId: "demo-mandate",
    merchant: { name: p.merchant, domain: p.merchant, category: "software" },
    amount: p.amount,
    currency: "USD",
    items: [{ description: p.merchant, qty: 1, unitPrice: p.amount }],
    justification: "Demo purchase from fleet registry",
    context: { visitedPages: [], reasoningTrace: "" },
    risk: {
      score: p.status === "declined" ? 85 : p.status === "held" ? 55 : 12,
      decision,
      signals: [],
      freeze: false,
    },
    status,
    createdAt: new Date(p.at),
  };
}

export default function AgentDetail() {
  const { id } = useParams<{ id: string }>();
  const { purchases } = useBo();
  const [data, setData] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const demoRows = useMemo(() => demoPurchasesForBeId(id, purchases), [id, purchases]);
  const fleetMatch = useMemo(
    () => INITIAL_AGENTS.filter((a) => a.beId === id || a.id === id),
    [id],
  );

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

  if (error && !data) return <p className="p-8 text-rose-600">Error: {error}</p>;
  if (!data) return <p className="p-8 text-[var(--leash-muted)]">Loading…</p>;

  const { agent, mandates } = data;
  const apiRequests = data.requests ?? [];
  const requests =
    apiRequests.length > 0
      ? apiRequests
      : demoRows.map((p) => purchaseToRequest(p, agent._id));
  const frozen = agent.status === "frozen";

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 p-6">
      <Link href="/" className="text-sm font-medium text-[var(--leash-blue)] hover:underline">
        ← Home
      </Link>
      <header
        className={`rounded-[12px] bg-white p-5 shadow-sm ring-1 ${
          frozen ? "ring-rose-300" : "ring-[var(--leash-border)]"
        }`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold text-[var(--leash-navy)]">{agent.name}</h1>
          <span
            className={`rounded-[9px] px-2 py-0.5 text-[11px] font-bold ${
              frozen ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-800"
            }`}
          >
            {frozen ? "FROZEN" : "ACTIVE"}
          </span>
        </div>
        <p className="mt-1 text-sm text-[var(--leash-muted)]">{agent.purpose}</p>
        {fleetMatch.length > 0 && (
          <p className="mt-2 text-xs text-[var(--leash-muted)]">
            Linked demo agents: {fleetMatch.map((a) => a.name).join(" · ")}
          </p>
        )}
        <div className="mt-4 max-w-xs">
          <TrustBar trust={agent.trust} />
        </div>
      </header>

      <section className="rounded-[12px] bg-white p-4 shadow-sm ring-1 ring-[var(--leash-border)]">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--leash-muted)]">
          Budgets
        </h2>
        {mandates.length === 0 && (
          <p className="text-sm text-[var(--leash-muted)]">No active mandates.</p>
        )}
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
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--leash-muted)]">
            Requests
          </h2>
          <span className="text-[11px] text-[var(--leash-muted)]">
            {requests.length} inside this agent
            {apiRequests.length === 0 && demoRows.length > 0 ? " · demo registry" : ""}
          </span>
        </div>
        {requests.length === 0 ? (
          <p className="rounded-[9px] bg-[var(--leash-canvas)] px-3 py-4 text-center text-sm text-[var(--leash-muted)]">
            No payment requests yet.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--leash-border)]">
            {requests.map((r) => (
              <li key={r._id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm first:pt-0 last:pb-0">
                <span className="font-mono text-[11px] text-[var(--leash-muted)]">
                  {timeOf(r.createdAt)}
                </span>
                <span className="min-w-0 flex-1 truncate font-medium text-[var(--leash-navy)]">
                  {r.merchant.name}
                </span>
                <span className="font-mono text-[var(--leash-navy)]">{money(r.amount)}</span>
                <ScorePill score={r.risk.score} decision={r.risk.decision} />
                <StatusBadge status={r.status} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
