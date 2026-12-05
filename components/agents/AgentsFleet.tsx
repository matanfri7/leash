"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Agent } from "@/lib/types";
import { TrustBar, money } from "@/components/ui";

type AgentCard = Omit<Agent, "history"> & {
  mandates: { _id: string; task: string; budget: number; spent: number; remaining: number }[];
};

export default function AgentsFleet() {
  const [agents, setAgents] = useState<AgentCard[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stop = false;
    async function tick() {
      try {
        const res = await fetch("/api/feed", { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
        if (!stop) {
          setAgents((json as { agents: AgentCard[] }).agents ?? []);
          setError(null);
        }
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
    <div className="mx-auto w-full max-w-4xl space-y-6 p-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Agents</h1>
        <p className="mt-1 text-sm text-[var(--leash-muted)]">Department budgets Leash protects. Prefer the Home map to drag & toggle.</p>
      </header>
      {error && <p className="text-sm text-amber-300">{error}</p>}
      <div className="grid gap-3 md:grid-cols-2">
        {agents.map((a) => (
          <Link
            key={a._id}
            href={`/agents/${a._id}`}
            className="rounded-xl border border-[var(--leash-border)] bg-[var(--leash-panel)] p-4 hover:border-slate-600"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">{a.name}</h2>
              <span className="text-[11px] font-bold text-emerald-300">{a.status.toUpperCase()}</span>
            </div>
            <p className="mt-1 text-sm text-slate-500">{a.purpose}</p>
            <div className="mt-3">
              <TrustBar trust={a.reputation} />
            </div>
            {a.mandates[0] && (
              <p className="mt-2 text-xs text-slate-500">
                {money(a.mandates[0].remaining)} left · {a.mandates[0].task}
              </p>
            )}
          </Link>
        ))}
      </div>
    </div>
  );
}
