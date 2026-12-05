"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Agent } from "@/lib/types";
import { TrustBar, money } from "@/components/ui";

type AgentCard = Omit<Agent, "history"> & {
  mandates: { _id: string; task: string; budget: number; spent: number; remaining: number }[];
};

type FeedLite = { agents: AgentCard[] };

const STUB_SECOPS = {
  _id: "secopsbot",
  name: "SecOpsBot",
  purpose: "MCP tool agent — ticket triage & connector health (UI stub for non-payment supervision).",
  status: "active" as const,
  trust: 62,
  mandates: [] as AgentCard["mandates"],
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
    <div className="mx-auto w-full max-w-5xl space-y-6 p-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Agents</h1>
        <p className="mt-1 text-sm text-slate-400">
          Fleet under Dana&apos;s supervision. Payment agents bind to Leash + Cognee; other MCP agents appear here as
          connectors come online.
        </p>
      </header>

      {error && (
        <p className="rounded-lg border border-amber-800 bg-amber-950/40 px-3 py-2 text-sm text-amber-200">
          Feed offline ({error}). Showing stubs only — seed Mongo to populate payment agents.
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {agents.map((a) => {
          const frozen = a.status === "frozen";
          return (
            <Link
              key={a._id}
              href={`/agents/${a._id}`}
              className={`rounded-xl border p-4 transition hover:border-slate-600 ${
                frozen ? "border-red-700 bg-red-950/30" : "border-slate-800 bg-slate-950/70"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold text-slate-50">{a.name}</h2>
                <span
                  className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                    frozen ? "bg-red-600 text-white" : "bg-emerald-500/20 text-emerald-300"
                  }`}
                >
                  {frozen ? "FROZEN" : "ACTIVE"}
                </span>
              </div>
              <p className="mt-1 text-sm text-slate-400">{a.purpose}</p>
              <div className="mt-3">
                <div className="mb-1 text-[11px] uppercase tracking-wider text-slate-500">Trust</div>
                <TrustBar trust={a.trust} />
              </div>
              {a.mandates[0] && (
                <p className="mt-3 text-xs text-slate-400">
                  Mandate: {a.mandates[0].task} · {money(a.mandates[0].remaining)} left
                </p>
              )}
            </Link>
          );
        })}

        <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/40 p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold text-slate-200">{STUB_SECOPS.name}</h2>
            <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-slate-300">MCP STUB</span>
          </div>
          <p className="mt-1 text-sm text-slate-400">{STUB_SECOPS.purpose}</p>
          <div className="mt-3">
            <div className="mb-1 text-[11px] uppercase tracking-wider text-slate-500">Trust</div>
            <TrustBar trust={STUB_SECOPS.trust} />
          </div>
          <p className="mt-3 text-xs text-slate-500">No payment mandate — supervised via connector policy only.</p>
        </div>
      </div>
    </div>
  );
}
