"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { Agent, IntentMandate, PaymentRequest } from "@/lib/types";
import { money, ReputationBar, ScorePill, StatusBadge, timeOf, yellowAt } from "./ui";

interface Detail {
  agent: Agent;
  mandates: IntentMandate[];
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

  if (error) return <p className="p-8 text-red-300">Error: {error}</p>;
  if (!data) return <p className="p-8 text-slate-400">Loading agent…</p>;
  const { agent, mandates, requests } = data;
  const frozen = agent.status === "frozen";
  const history = [...agent.history].sort((a, b) => +new Date(b.at) - +new Date(a.at));

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-6">
      <Link href="/" className="text-sm text-slate-400 hover:text-slate-200">
        ← Dashboard
      </Link>
      <header className={`rounded-xl border p-5 ${frozen ? "border-red-700 bg-red-950/40" : "border-slate-800 bg-slate-950/70"}`}>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">🤖 {agent.name}</h1>
          <span className={`rounded px-2 py-0.5 text-xs font-bold ${frozen ? "bg-red-600 text-white" : "bg-emerald-500/20 text-emerald-300"}`}>
            {frozen ? "🧊 FROZEN" : "ACTIVE"}
          </span>
        </div>
        <p className="mt-1 text-slate-400">{agent.purpose}</p>
        {frozen && agent.frozenReason && <p className="mt-2 text-sm text-red-200">{agent.frozenReason}</p>}
      </header>

      <div className="grid gap-4 md:grid-cols-3">
        <Card title="Agent Reputation (earned autonomy)">
          <ReputationBar reputation={agent.reputation} />
          <p className="mt-2 text-xs text-slate-400">
            Yellow at score ≥ {yellowAt(agent.reputation)} · red at ≥ 70 · Enforce {agent.enforce ? "ON" : "off"}
          </p>
        </Card>
        <Card title="Policy (hard rules, L0)">
          <ul className="space-y-1 text-sm">
            <li>Per transaction: {money(agent.policy.perTxLimit)}</li>
            <li>Daily: {money(agent.policy.dailyLimit)}</li>
            <li>Blocked: {agent.policy.blockedCategories.join(", ") || "none"}</li>
            {agent.policy.blockedDomains.length > 0 && <li>Blocked domains: {agent.policy.blockedDomains.join(", ")}</li>}
          </ul>
        </Card>
        <Card title="Intent Mandates">
          {mandates.map((m) => (
            <div key={m._id} className="text-sm">
              <p>{m.task}</p>
              <p className="text-xs text-slate-400">
                {money(m.spent)} / {money(m.budget)} · {m.allowedCategories.join(", ")} · expires {timeOf(m.expiresAt)}
              </p>
            </div>
          ))}
        </Card>
      </div>

      <Card title="Payment requests">
        {!requests.length && <p className="text-sm text-slate-500">None yet.</p>}
        <div className="divide-y divide-slate-800">
          {requests.map((r) => (
            <Link key={r._id} href={`/requests/${r._id}`} className="flex items-center gap-3 py-2 text-sm hover:bg-slate-900/60">
              <span className="font-mono text-xs text-slate-500">{timeOf(r.createdAt)}</span>
              <span className="flex-1 truncate">
                {r.merchant.name} <span className="font-mono text-xs text-slate-500">{r.merchant.domain}</span>
              </span>
              <span className="font-mono">{money(r.amount)}</span>
              <ScorePill score={r.risk.score} color={r.risk.color} />
              <StatusBadge status={r.status} />
            </Link>
          ))}
        </div>
      </Card>

      <Card title={`Spending history (${history.length}) — baseline for L4`}>
        <div className="grid grid-cols-[1fr_auto_auto] gap-x-6 gap-y-1 text-sm">
          {history.map((h, i) => (
            <div key={i} className="contents">
              <span className="font-mono text-slate-300">{h.merchantDomain}</span>
              <span className="text-slate-400">{h.category}</span>
              <span className="text-right font-mono">{money(h.amount)}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">{title}</h2>
      {children}
    </section>
  );
}
