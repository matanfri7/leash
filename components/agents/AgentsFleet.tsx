"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Agent } from "@/lib/types";
import { AGENT_DISPLAY, CHANNEL_AGENTS, MONK } from "@/lib/demo/monk";
import { TrustBar, money } from "@/components/ui";

type AgentCard = Omit<Agent, "history"> & {
  mandates: { _id: string; task: string; budget: number; spent: number; remaining: number }[];
};

type FeedLite = { agents: AgentCard[] };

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
          setAgents((json as FeedLite).agents ?? []);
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
    <div className="mx-auto w-full max-w-5xl space-y-8 p-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Agents</h1>
        <p className="mt-1 text-sm text-slate-400">
          Payables agents (demo IDs intact for BE harness) plus Julia & Ryan as supervised collections channels — no
          invented payment agents.
        </p>
      </header>

      {error && (
        <p className="rounded-lg border border-amber-800 bg-amber-950/40 px-3 py-2 text-sm text-amber-200">
          Feed offline ({error}). Seed Mongo to populate payment agents.
        </p>
      )}

      <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Payment · card access</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {agents.map((a) => {
            const frozen = a.status === "frozen";
            const display = AGENT_DISPLAY[a._id];
            return (
              <Link
                key={a._id}
                href={`/agents/${a._id}`}
                className={`rounded-xl border p-4 transition hover:border-slate-600 ${
                  frozen ? "border-red-700 bg-red-950/30" : "border-[var(--monk-border)] bg-[var(--monk-panel)]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold text-slate-50">{a.name}</h3>
                  <span
                    className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                      frozen ? "bg-red-600 text-white" : "bg-emerald-500/15 text-[var(--monk-accent)]"
                    }`}
                  >
                    {frozen ? "FROZEN" : "ACTIVE"}
                  </span>
                </div>
                {display && (
                  <p className="mt-1 text-[11px] uppercase tracking-wider text-slate-500">
                    {display.role} · {display.lane}
                  </p>
                )}
                <p className="mt-1 text-sm text-slate-400">{display?.blurb ?? a.purpose}</p>
                <div className="mt-3">
                  <div className="mb-1 text-[11px] uppercase tracking-wider text-slate-500">Trust</div>
                  <TrustBar trust={a.trust} />
                </div>
                {a.mandates[0] && (
                  <p className="mt-3 text-xs text-slate-400">
                    Playbook: {a.mandates[0].task} · {money(a.mandates[0].remaining)} left
                  </p>
                )}
              </Link>
            );
          })}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Collections channels · no card · {MONK.company} native
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          {CHANNEL_AGENTS.map((a) => (
            <div
              key={a.id}
              className="rounded-xl border border-dashed border-[var(--monk-border)] bg-[var(--monk-panel)]/60 p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold text-slate-100">{a.name}</h3>
                <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-slate-300">
                  SUPERVISED
                </span>
              </div>
              <p className="mt-1 text-[11px] uppercase tracking-wider text-slate-500">{a.channel}</p>
              <p className="mt-2 text-sm text-slate-400">{a.blurb}</p>
              <p className="mt-3 font-mono text-[11px] text-slate-600">MCP: {a.connectors.join(", ")}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
