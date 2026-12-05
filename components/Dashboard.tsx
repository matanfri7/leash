"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Agent, Alert, PaymentRequest } from "@/lib/types";
import { money, ScorePill, SignalList, StatusBadge, timeOf, TrustBar, useAction } from "./ui";

type AgentCard = Omit<Agent, "history"> & {
  mandates: { _id: string; task: string; budget: number; spent: number; remaining: number }[];
};

interface Feed {
  requests: PaymentRequest[];
  agents: AgentCard[];
  alerts: Alert[];
  stats: { spendToday: number; approved: number; held: number; declined: number };
}

export default function Dashboard() {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [offline, setOffline] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const action = useAction();

  useEffect(() => {
    let stop = false;
    async function tick() {
      try {
        const res = await fetch("/api/feed", { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
        if (stop) return;
        const data = json as Feed;
        const ids = [...data.requests.map((r) => r._id), ...data.alerts.map((a) => a._id)];
        if (seen.current) {
          const newIds = ids.filter((id) => !seen.current!.has(id));
          if (newIds.length) {
            setFresh(new Set(newIds));
            const newest = data.requests.find((r) => newIds.includes(r._id));
            if (newest && newest.status !== "approved") setExpanded(newest._id);
          }
        }
        seen.current = new Set(ids);
        setFeed(data);
        setOffline(null);
      } catch (e) {
        if (!stop) setOffline(e instanceof Error ? e.message : String(e));
      }
    }
    tick();
    const t = setInterval(tick, 1000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, []);

  const pending = feed?.requests.filter((r) => r.status === "pending_review") ?? [];
  const agentName = (id: string) => feed?.agents.find((a) => a._id === id)?.name ?? id;
  const allFrozen = !!feed?.agents.length && feed.agents.every((a) => a.status === "frozen");

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col gap-4 p-6">
      <header className="flex flex-wrap items-center gap-4 rounded-[12px] bg-white px-5 py-3 shadow-sm ring-1 ring-[var(--leash-border)]">
        <div className="min-w-[160px]">
          <h1 className="text-lg font-bold text-[var(--leash-navy)]">Live activity</h1>
          <p className="flex items-center gap-1.5 text-xs text-[var(--leash-muted)]">
            <span className={`live-dot h-2 w-2 rounded-full ${offline ? "bg-rose-500" : "bg-[var(--leash-ok)]"}`} />
            {offline ? "offline" : "watching spend"}
          </p>
        </div>
        <div className="flex flex-1 flex-wrap justify-center gap-2">
          <Stat label="Today" value={money(feed?.stats.spendToday ?? 0)} />
          <Stat label="Approved" value={feed?.stats.approved ?? 0} tone="text-[var(--leash-ok)]" />
          <Stat label="Held" value={feed?.stats.held ?? 0} tone="text-[var(--leash-warn)]" />
          <Stat label="Blocked" value={feed?.stats.declined ?? 0} tone="text-[var(--leash-danger)]" />
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => {
              if (confirm("Reset demo data?")) action.run("reset", "/api/reset");
            }}
            className="rounded-[9px] border border-[var(--leash-border)] px-3 py-2 text-xs font-medium text-[var(--leash-navy)]"
            disabled={action.busy === "reset"}
          >
            Reset
          </button>
          <button
            onClick={() => {
              if (confirm("Freeze every payment agent now?")) action.run("kill", "/api/kill-switch");
            }}
            disabled={action.busy === "kill" || allFrozen}
            className={`rounded-[9px] bg-[var(--leash-danger)] px-4 py-2 text-xs font-bold text-white disabled:opacity-50 ${allFrozen ? "" : "pulse-ring"}`}
          >
            {allFrozen ? "All frozen" : "Stop all spending"}
          </button>
        </div>
      </header>

      {offline && (
        <div className="rounded-[12px] bg-rose-50 px-4 py-2 text-sm text-rose-700 ring-1 ring-rose-200">
          Can&apos;t reach API: {offline}. Run <code>npm run db:local</code> and <code>npm run seed</code>.
        </div>
      )}

      <div className="grid flex-1 grid-cols-1 gap-4 lg:grid-cols-[260px_minmax(0,1fr)_300px]">
        <section className="space-y-2">
          <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-[var(--leash-muted)]">Agents</h2>
          {feed?.agents.map((a) => {
            const frozen = a.status === "frozen";
            return (
              <div
                key={a._id}
                className={`rounded-[12px] bg-white p-3 shadow-sm ring-1 ${frozen ? "ring-rose-300" : "ring-[var(--leash-border)]"}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <Link href={`/agents/${a._id}`} className="font-semibold text-[var(--leash-navy)] hover:underline">
                    {a.name}
                  </Link>
                  <span className={`text-[10px] font-bold ${frozen ? "text-rose-600" : "text-[var(--leash-ok)]"}`}>
                    {frozen ? "FROZEN" : "ACTIVE"}
                  </span>
                </div>
                <div className="mt-2">
                  <TrustBar trust={a.trust} />
                </div>
                {a.mandates[0] && (
                  <p className="mt-2 text-xs text-[var(--leash-muted)]">
                    {money(a.mandates[0].spent)} / {money(a.mandates[0].budget)}
                  </p>
                )}
                <button
                  onClick={() => action.run(`freeze-${a._id}`, `/api/agents/${a._id}/freeze`, { freeze: !frozen })}
                  className="mt-2 w-full rounded-[9px] border border-[var(--leash-border)] py-1.5 text-xs font-semibold text-[var(--leash-navy)]"
                >
                  {frozen ? "Unfreeze" : "Freeze"}
                </button>
              </div>
            );
          })}
        </section>

        <section>
          <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-[var(--leash-muted)]">
            Payment requests
          </h2>
          <div className="overflow-hidden rounded-[12px] bg-white shadow-sm ring-1 ring-[var(--leash-border)]">
            {!feed?.requests.length && (
              <p className="p-8 text-center text-sm text-[var(--leash-muted)]">
                Quiet. Run <code className="text-[var(--leash-navy)]">npm run demo:1</code>
              </p>
            )}
            {feed?.requests.map((r) => {
              const open = expanded === r._id;
              const critical = r.risk.signals.some((s) => s.severity === "critical");
              return (
                <div
                  key={r._id}
                  className={`border-b border-[var(--leash-border)] last:border-0 ${fresh.has(r._id) ? "row-enter" : ""} ${critical ? "bg-rose-50/60" : ""}`}
                >
                  <button
                    onClick={() => setExpanded(open ? null : r._id)}
                    className="grid w-full grid-cols-[56px_100px_minmax(0,1fr)_80px_48px_110px] items-center gap-2 px-3 py-2.5 text-left hover:bg-[var(--leash-canvas)]"
                  >
                    <span className="font-mono text-[11px] text-[var(--leash-muted)]">{timeOf(r.createdAt)}</span>
                    <span className="truncate text-sm font-medium text-[var(--leash-navy)]">{agentName(r.agentId)}</span>
                    <span className="min-w-0 truncate text-sm text-[var(--leash-navy)]">{r.merchant.name}</span>
                    <span className="text-right font-mono text-sm">{money(r.amount)}</span>
                    <ScorePill score={r.risk.score} decision={r.risk.decision} />
                    <span className="flex justify-end">
                      <StatusBadge status={r.status} />
                    </span>
                  </button>
                  {open && (
                    <div className="space-y-2 border-t border-[var(--leash-border)] bg-[var(--leash-canvas)] px-3 py-3">
                      <p className="text-xs italic text-[var(--leash-muted)]">“{r.justification}”</p>
                      <SignalList signals={r.risk.signals} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-[var(--leash-muted)]">
            Needs you {pending.length > 0 && `(${pending.length})`}
          </h2>
          {!pending.length && (
            <p className="rounded-[12px] border border-dashed border-[var(--leash-border)] bg-white p-4 text-center text-sm text-[var(--leash-muted)]">
              Nothing waiting
            </p>
          )}
          {pending.map((r) => (
            <div key={r._id} className="rounded-[12px] bg-amber-50 p-3 ring-1 ring-amber-200">
              <div className="font-semibold text-[var(--leash-navy)]">{agentName(r.agentId)}</div>
              <p className="text-sm">
                {money(r.amount)} · {r.merchant.name}
              </p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  onClick={() => action.run(`a-${r._id}`, `/api/requests/${r._id}/decide`, { action: "approve" })}
                  className="rounded-[9px] bg-[var(--leash-ok)] py-2 text-xs font-bold text-white"
                >
                  Approve
                </button>
                <button
                  onClick={() => action.run(`d-${r._id}`, `/api/requests/${r._id}/decide`, { action: "deny" })}
                  className="rounded-[9px] bg-white py-2 text-xs font-bold text-rose-600 ring-1 ring-[var(--leash-border)]"
                >
                  Deny
                </button>
              </div>
            </div>
          ))}
          <h2 className="px-1 pt-2 text-xs font-semibold uppercase tracking-wide text-[var(--leash-muted)]">Alerts</h2>
          {feed?.alerts.map((a) => (
            <div
              key={a._id}
              className={`rounded-[12px] px-3 py-2 text-sm ring-1 ${
                a.severity === "critical"
                  ? `bg-rose-50 text-rose-800 ring-rose-200 ${fresh.has(a._id) ? "flash-red" : ""}`
                  : "bg-white text-[var(--leash-navy)] ring-[var(--leash-border)]"
              }`}
            >
              {a.message}
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}

function Stat({ label, value, tone = "text-[var(--leash-navy)]" }: { label: string; value: string | number; tone?: string }) {
  return (
    <div className="min-w-20 rounded-[9px] bg-[var(--leash-canvas)] px-3 py-1.5 text-center">
      <div className={`font-mono text-lg font-bold ${tone}`}>{value}</div>
      <div className="text-[10px] uppercase tracking-wide text-[var(--leash-muted)]">{label}</div>
    </div>
  );
}
