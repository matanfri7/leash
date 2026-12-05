"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Agent, Alert, PaymentRequest } from "@/lib/types";
import { DEMO_MEMORY_INCIDENTS, loadMemoryIncidents, type MemoryIncident } from "@/lib/demo/connectors";
import { agentLane, agentRole, MONK } from "@/lib/demo/monk";
import { enrichRequest } from "@/lib/demo/tool-surfaces";
import ToolEvidence from "@/components/evidence/ToolEvidence";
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
  const [memory, setMemory] = useState<MemoryIncident[]>(DEMO_MEMORY_INCIDENTS);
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
    async function mem() {
      const { incidents } = await loadMemoryIncidents();
      if (!stop) setMemory(incidents);
    }
    tick();
    mem();
    const t = setInterval(tick, 1000);
    const m = setInterval(mem, 5000);
    return () => {
      stop = true;
      clearInterval(t);
      clearInterval(m);
    };
  }, []);

  const pending = feed?.requests.filter((r) => r.status === "pending_review") ?? [];
  const agentName = (id: string) => feed?.agents.find((a) => a._id === id)?.name ?? id;
  const allFrozen = !!feed?.agents.length && feed.agents.every((a) => a.status === "frozen");

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-4 p-4">
      <header className="flex flex-wrap items-center gap-4 rounded-xl border border-[var(--monk-border)] bg-[var(--monk-panel)]/90 px-5 py-3">
        <div className="min-w-[180px]">
          <h1 className="text-lg font-bold leading-tight tracking-tight">Live Ops</h1>
          <p className="flex items-center gap-1.5 text-xs text-slate-400">
            <span className={`live-dot h-2 w-2 rounded-full ${offline ? "bg-red-500" : "bg-[var(--monk-accent)]"}`} />
            {offline ? "offline" : "exception queue · guardrails live"}
          </p>
        </div>

        <div className="flex flex-1 flex-wrap justify-center gap-3">
          <Stat label="Spend today" value={money(feed?.stats.spendToday ?? 0)} />
          <Stat label="Approved" value={feed?.stats.approved ?? 0} tone="text-[var(--monk-accent)]" />
          <Stat label="Held" value={feed?.stats.held ?? 0} tone="text-[var(--monk-warn)]" />
          <Stat label="Declined" value={feed?.stats.declined ?? 0} tone="text-[var(--monk-danger)]" />
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/connectors"
            className="rounded-lg border border-[var(--monk-accent-muted)]/50 px-3 py-2 text-xs font-medium text-[var(--monk-accent)] hover:bg-emerald-950/30"
          >
            Fleet memory
          </Link>
          <button
            onClick={() => {
              if (confirm("Reset and reseed all demo data?")) action.run("reset", "/api/reset");
            }}
            className="rounded-lg border border-[var(--monk-border)] px-3 py-2 text-xs text-slate-300 hover:bg-slate-900"
            disabled={action.busy === "reset"}
          >
            {action.busy === "reset" ? "Resetting…" : "Reset demo"}
          </button>
          <button
            onClick={() => {
              if (confirm("KILL SWITCH: freeze every payment agent now?")) action.run("kill", "/api/kill-switch");
            }}
            disabled={action.busy === "kill" || allFrozen}
            className={`rounded-lg bg-[var(--monk-danger)] px-5 py-2.5 text-sm font-black tracking-wider text-white shadow-lg shadow-red-900/40 hover:brightness-110 disabled:opacity-50 ${allFrozen ? "" : "pulse-ring"}`}
          >
            {allFrozen ? "ALL AGENTS FROZEN" : "KILL SWITCH"}
          </button>
        </div>
      </header>

      <p className="px-1 text-xs text-slate-500">
        {MONK.pitch} · Buyer lens: {MONK.buyer}
      </p>

      {offline && (
        <div className="rounded-lg border border-red-900/60 bg-red-950/50 px-4 py-2 text-sm text-red-200">
          Can&apos;t reach Leash API: {offline}. Start Mongo + seed (
          <code className="text-red-100">npm run db:local</code>, <code className="text-red-100">npm run seed</code>).
        </div>
      )}
      {action.error && (
        <div
          className="cursor-pointer rounded-lg border border-amber-800 bg-amber-950/60 px-4 py-2 text-sm text-amber-200"
          onClick={action.clearError}
        >
          Action failed: {action.error} (click to dismiss)
        </div>
      )}

      <div className="grid flex-1 grid-cols-1 gap-4 lg:grid-cols-[300px_minmax(0,1fr)_340px]">
        <section className="space-y-3">
          <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-slate-500">Payment agents</h2>
          {feed?.agents.map((a) => {
            const frozen = a.status === "frozen";
            return (
              <div
                key={a._id}
                className={`rounded-xl border p-4 transition-colors ${
                  frozen
                    ? "border-red-800/70 bg-red-950/35"
                    : "border-[var(--monk-border)] bg-[var(--monk-panel)]/80"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <Link href={`/agents/${a._id}`} className="font-semibold hover:underline">
                    {a.name}
                  </Link>
                  <span
                    className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                      frozen ? "bg-red-600 text-white" : "bg-emerald-500/15 text-[var(--monk-accent)]"
                    }`}
                  >
                    {frozen ? "FROZEN" : "ACTIVE"}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  {agentRole(a._id)} · {agentLane(a._id)}
                </p>
                {frozen && a.frozenReason && (
                  <p className="mt-2 rounded bg-red-900/50 px-2 py-1 text-xs text-red-200">{a.frozenReason}</p>
                )}
                <div className="mt-3">
                  <div className="mb-1 text-[11px] uppercase tracking-wider text-slate-500">Trust</div>
                  <TrustBar trust={a.trust} />
                </div>
                {a.mandates.map((m) => (
                  <div key={m._id} className="mt-3">
                    <div className="text-[11px] uppercase tracking-wider text-slate-500">Playbook</div>
                    <p className="text-sm text-slate-200">{m.task}</p>
                    <div className="mt-1 flex justify-between text-xs text-slate-400">
                      <span>
                        {money(m.spent)} of {money(m.budget)}
                      </span>
                      <span className={m.remaining < 0 ? "text-red-300" : "text-slate-300"}>
                        {money(m.remaining)} left
                      </span>
                    </div>
                    <div className="mt-1 h-1 overflow-hidden rounded bg-slate-800">
                      <div
                        className="h-full bg-sky-500 transition-all duration-700"
                        style={{ width: `${Math.min(100, (m.spent / m.budget) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
                <button
                  onClick={() => action.run(`freeze-${a._id}`, `/api/agents/${a._id}/freeze`, { freeze: !frozen })}
                  disabled={action.busy === `freeze-${a._id}`}
                  className={`mt-4 w-full rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    frozen
                      ? "bg-slate-800 text-slate-200 hover:bg-slate-700"
                      : "border border-red-900/60 text-red-300 hover:bg-red-950"
                  }`}
                >
                  {frozen ? "Unfreeze" : "Freeze card"}
                </button>
              </div>
            );
          })}
        </section>

        <section className="min-w-0">
          <h2 className="mb-3 px-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
            Live payment requests
          </h2>
          <div className="overflow-hidden rounded-xl border border-[var(--monk-border)] bg-[var(--monk-panel)]/80">
            {!feed?.requests.length && (
              <p className="p-8 text-center text-sm text-slate-500">
                Quiet queue. Run <code className="text-slate-300">npm run demo:1</code> then{" "}
                <code className="text-slate-300">demo:2</code> / <code className="text-slate-300">demo:3</code>.
              </p>
            )}
            {feed?.requests.map((r) => {
              const open = expanded === r._id;
              const critical = r.risk.signals.some((s) => s.severity === "critical");
              const enrichment = enrichRequest(r, memory);
              return (
                <div
                  key={r._id}
                  className={`border-b border-[var(--monk-border)]/80 last:border-0 ${fresh.has(r._id) ? "row-enter" : ""} ${critical ? "bg-red-950/20" : ""}`}
                >
                  <button
                    onClick={() => setExpanded(open ? null : r._id)}
                    className="grid w-full grid-cols-[64px_110px_minmax(0,1fr)_90px_52px_130px] items-center gap-3 px-4 py-3 text-left hover:bg-slate-900/50"
                  >
                    <span className="font-mono text-xs text-slate-500">{timeOf(r.createdAt)}</span>
                    <span className="truncate text-sm font-medium">{agentName(r.agentId)}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm">{r.merchant.name}</span>
                      <span className="block truncate font-mono text-xs text-slate-500">{r.merchant.domain}</span>
                    </span>
                    <span className="text-right font-mono text-sm">{money(r.amount)}</span>
                    <ScorePill score={r.risk.score} decision={r.risk.decision} />
                    <span className="flex flex-col items-end gap-1">
                      <StatusBadge status={r.status} />
                      {r.charged && <span className="text-[10px] text-[var(--monk-accent)]">charged</span>}
                      {r.risk.freeze && (
                        <span className="text-[10px] font-bold text-[var(--monk-danger)]">card frozen</span>
                      )}
                    </span>
                  </button>
                  {open && (
                    <div className="space-y-3 border-t border-[var(--monk-border)] bg-[#0a0c0f] px-4 py-4">
                      <div className="grid gap-3 text-xs text-slate-400 md:grid-cols-2">
                        <div>
                          <div className="mb-1 uppercase tracking-wider text-slate-500">Cart</div>
                          {r.items.map((i, k) => (
                            <div key={k} className="text-slate-200">
                              {i.qty} × {i.description} @ {money(i.unitPrice)}{" "}
                              {i.category && <span className="font-mono text-slate-500">[{i.category}]</span>}
                            </div>
                          ))}
                        </div>
                        <div>
                          <div className="mb-1 uppercase tracking-wider text-slate-500">
                            Agent justification <span className="text-amber-400">(untrusted)</span>
                          </div>
                          <p className="italic text-slate-300">“{r.justification}”</p>
                        </div>
                        <div>
                          <div className="mb-1 uppercase tracking-wider text-slate-500">
                            Pages visited (harness · trusted)
                          </div>
                          {r.context.visitedPages.length ? (
                            r.context.visitedPages.map((p, k) => (
                              <div key={k} className="truncate font-mono text-slate-300">
                                {p.domain} <span className="text-slate-600">{p.url}</span>
                              </div>
                            ))
                          ) : (
                            <span>none</span>
                          )}
                        </div>
                        <div>
                          <div className="mb-1 uppercase tracking-wider text-slate-500">Decision</div>
                          <span className="text-slate-200">
                            score {r.risk.score} · review at ≥ {r.risk.reviewAt ?? "–"} · decline at ≥ 70 · by{" "}
                            {r.decidedBy ?? "pending"}
                          </span>
                          {r.ticketId && (
                            <div className="mt-1 font-mono text-[var(--monk-accent)]">ticket {r.ticketId}</div>
                          )}
                        </div>
                      </div>
                      <SignalList signals={r.risk.signals} />
                      <ToolEvidence enrichment={enrichment} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <section className="space-y-4">
          <div>
            <h2 className="mb-3 flex items-center gap-2 px-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Exception queue
              {pending.length > 0 && (
                <span className="rounded-full bg-[var(--monk-warn)] px-2 text-[11px] font-bold text-slate-950">
                  {pending.length}
                </span>
              )}
            </h2>
            <div className="space-y-3">
              {!pending.length && (
                <p className="rounded-xl border border-dashed border-[var(--monk-border)] p-4 text-center text-sm text-slate-500">
                  Nothing waiting — same pattern as cash-app review.
                </p>
              )}
              {pending.map((r) => (
                <div
                  key={r._id}
                  className={`rounded-xl border border-amber-700/50 bg-amber-950/25 p-4 ${fresh.has(r._id) ? "row-enter" : ""}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{agentName(r.agentId)}</span>
                    <ScorePill score={r.risk.score} decision={r.risk.decision} />
                  </div>
                  <p className="mt-1 text-sm">
                    {money(r.amount)} at {r.merchant.name}{" "}
                    <span className="font-mono text-xs text-slate-400">{r.merchant.domain}</span>
                  </p>
                  <ul className="mt-2 space-y-0.5 text-xs text-amber-200/90">
                    {r.risk.signals
                      .filter((s) => s.points > 0 || s.code === "LAYER_UNAVAILABLE")
                      .map((s, i) => (
                        <li key={i}>
                          • {s.message} {s.points > 0 && <span className="font-mono text-amber-400">(+{s.points})</span>}
                        </li>
                      ))}
                  </ul>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button
                      onClick={() => action.run(`a-${r._id}`, `/api/requests/${r._id}/decide`, { action: "approve" })}
                      disabled={!!action.busy}
                      className="rounded-lg bg-[var(--monk-accent-muted)] py-2 text-sm font-bold text-white hover:brightness-110 disabled:opacity-50"
                    >
                      Approve
                    </button>
                    <button
                      onClick={() => action.run(`d-${r._id}`, `/api/requests/${r._id}/decide`, { action: "deny" })}
                      disabled={!!action.busy}
                      className="rounded-lg bg-slate-800 py-2 text-sm font-bold text-red-300 hover:bg-slate-700 disabled:opacity-50"
                    >
                      Deny
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h2 className="mb-3 px-1 text-xs font-semibold uppercase tracking-wider text-slate-500">Alerts</h2>
            <div className="space-y-2">
              {!feed?.alerts.length && (
                <p className="rounded-xl border border-dashed border-[var(--monk-border)] p-4 text-center text-sm text-slate-500">
                  All quiet.
                </p>
              )}
              {feed?.alerts.map((a) => (
                <div
                  key={a._id}
                  className={`rounded-lg border px-3 py-2 text-sm ${
                    a.severity === "critical"
                      ? `border-red-600/70 bg-red-950/50 text-red-100 ${fresh.has(a._id) ? "flash-red" : ""}`
                      : a.severity === "high"
                        ? "border-orange-800/70 bg-orange-950/30 text-orange-100"
                        : "border-[var(--monk-border)] bg-[var(--monk-panel)] text-slate-300"
                  }`}
                >
                  <div className="flex items-center gap-2 text-[11px] uppercase tracking-wider opacity-80">
                    <span className="font-bold">{a.severity}</span>
                    <span className="font-mono">{timeOf(a.createdAt)}</span>
                  </div>
                  <p className="mt-0.5 break-words">{a.message}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function Stat({ label, value, tone = "text-slate-100" }: { label: string; value: string | number; tone?: string }) {
  return (
    <div className="min-w-24 rounded-lg bg-[#0a0c0f] px-4 py-1.5 text-center ring-1 ring-[var(--monk-border)]">
      <div className={`font-mono text-xl font-bold ${tone}`}>{value}</div>
      <div className="text-[10px] uppercase tracking-wider text-slate-500">{label}</div>
    </div>
  );
}
