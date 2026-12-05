"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { DashboardStats } from "@/lib/analytics";
import type { Agent, Alert, PaymentRequest } from "@/lib/types";
import { CartTable } from "./CartTable";
import { CheckMerchant } from "./CheckMerchant";
import { FleetMemoryPanel } from "./FleetMemoryPanel";
import { FleetView } from "./FleetView";
import { Governance } from "./Governance";
import { COLOR_DOT, money, ReputationBar, ScorePill, SignalList, StatusBadge, timeOf, useAction, yellowAt } from "./ui";

type AgentCard = Omit<Agent, "history"> & {
  mandates: { _id: string; task: string; budget: number; spent: number; remaining: number; fulfilled: boolean }[];
};

export interface Feed {
  requests: PaymentRequest[];
  agents: AgentCard[];
  alerts: Alert[];
  stats: DashboardStats;
}

export default function Dashboard() {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [offline, setOffline] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const seen = useRef<Set<string> | null>(null);
  const [tick, setTick] = useState(0);
  const [transport, setTransport] = useState("connecting…");
  const [tab, setTab] = useState<"live" | "fleet" | "governance">("live");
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
            // auto-expand the newest flagged request so the "why" is visible on stage
            const newest = data.requests.find((r) => newIds.includes(r._id));
            if (newest && newest.risk.color !== "green") setExpanded(newest._id);
          }
        }
        seen.current = new Set(ids);
        setFeed(data);
        setTick((t) => t + 1);
        setOffline(null);
      } catch (e) {
        if (!stop) setOffline(e instanceof Error ? e.message : String(e));
      }
    }
    tick();

    // Live updates: MongoDB Change Streams over SSE (/api/stream). Polling is the fallback.
    let poll: ReturnType<typeof setInterval> | null = null;
    let pending: ReturnType<typeof setTimeout> | null = null;
    const startPolling = (why: string) => {
      setTransport(`polling (${why})`);
      if (!poll) poll = setInterval(tick, 1000);
    };
    let es: EventSource | null = null;
    if (typeof EventSource !== "undefined") {
      es = new EventSource("/api/stream");
      es.addEventListener("ready", () => {
        setTransport("change stream");
        if (poll) {
          clearInterval(poll);
          poll = null;
        }
      });
      es.addEventListener("change", () => {
        // debounce bursts (one payment writes several documents)
        if (!pending) pending = setTimeout(() => ((pending = null), tick()), 150);
      });
      es.addEventListener("unsupported", () => {
        es?.close();
        startPolling("change streams unavailable");
      });
      es.onerror = () => startPolling("stream reconnecting");
    } else startPolling("no EventSource");
    const safety = setInterval(tick, 10000); // belt and braces
    return () => {
      stop = true;
      es?.close();
      if (poll) clearInterval(poll);
      if (pending) clearTimeout(pending);
      clearInterval(safety);
    };
  }, []);

  const attention = feed?.requests.filter((r) => r.status === "attention") ?? [];
  const agentName = (id: string) => feed?.agents.find((a) => a._id === id)?.name ?? id;
  const allFrozen = !!feed?.agents.length && feed.agents.every((a) => a.status === "frozen");

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-4 p-4">
      {/* ---------- top bar ---------- */}
      <header className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-800 bg-slate-950/80 px-5 py-3">
        <div className="flex items-center gap-3">
          <div className="grid h-9 w-9 place-items-center rounded-lg bg-gradient-to-br from-emerald-400 to-sky-500 text-lg font-black text-slate-950">
            L
          </div>
          <div>
            <h1 className="text-lg font-bold leading-tight">Leash</h1>
            <p className="text-xs text-slate-400">Spend monitoring for autonomous agents</p>
          </div>
          <span className="ml-2 flex items-center gap-1.5 text-xs text-slate-400">
            <span className={`live-dot h-2 w-2 rounded-full ${offline ? "bg-red-500" : "bg-emerald-400"}`} />
            {offline ? "offline" : "live"}
            <span className="text-slate-600">· {transport}</span>
          </span>
          <span className="rounded bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold tracking-wider text-sky-300 ring-1 ring-sky-500/40">
            MONITOR MODE
          </span>
        </div>

        <div className="flex flex-1 flex-wrap justify-center gap-3">
          <Stat label="Spend today" value={money(feed?.stats.spendToday ?? 0)} />
          <Stat label="Green" value={feed?.stats.green ?? 0} tone="text-emerald-300" />
          <Stat label="Yellow" value={feed?.stats.yellow ?? 0} tone="text-amber-300" />
          <Stat label="Red" value={feed?.stats.red ?? 0} tone="text-red-300" />
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              if (confirm("Reset and reseed all demo data?")) action.run("reset", "/api/reset");
            }}
            className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800"
            disabled={action.busy === "reset"}
          >
            {action.busy === "reset" ? "Resetting…" : "Reset demo"}
          </button>
          <button
            onClick={() => {
              if (confirm("KILL SWITCH: freeze every agent now?")) action.run("kill", "/api/kill-switch");
            }}
            disabled={action.busy === "kill" || allFrozen}
            className={`rounded-lg bg-red-600 px-5 py-2.5 text-sm font-black tracking-wider text-white shadow-lg shadow-red-900/50 hover:bg-red-500 disabled:opacity-50 ${allFrozen ? "" : "pulse-ring"}`}
          >
            {allFrozen ? "ALL AGENTS FROZEN" : "⏻ KILL SWITCH"}
          </button>
        </div>
      </header>

      <nav className="flex gap-1 px-1">
        {(
          [
            ["live", "Live"],
            ["fleet", "Fleet view"],
            ["governance", "Governance"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`rounded-lg px-4 py-1.5 text-sm font-semibold ${tab === k ? "bg-slate-800 text-white" : "text-slate-400 hover:bg-slate-900"}`}
          >
            {label}
          </button>
        ))}
      </nav>

      {tab === "fleet" && <FleetView tick={Math.floor(tick / 2)} />}
      {tab === "governance" && <Governance tick={Math.floor(tick / 5)} />}

      {tab === "live" && feed && (feed.stats.spendPerAgent.length > 0 || feed.stats.topRiskyMerchants.length > 0) && (
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3">
            <div className="mb-2 flex items-center gap-2 text-[11px] uppercase tracking-wider text-slate-500">
              Spend per agent today <span className="normal-case tracking-normal text-slate-600">· $group + $lookup</span>
            </div>
            {feed.stats.spendPerAgent.map((a) => {
              const max = Math.max(1, ...feed.stats.spendPerAgent.map((x) => x.spend));
              return (
                <div key={a.agentId} className="flex items-center gap-2 text-xs">
                  <span className="w-24 truncate text-slate-300">{a.name}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded bg-slate-800">
                    <div className="h-full bg-sky-500" style={{ width: `${(a.spend / max) * 100}%` }} />
                  </div>
                  <span className="w-16 text-right font-mono text-slate-200">{money(a.spend)}</span>
                  <span className="w-14 text-right text-slate-500">
                    {a.requests} req{a.red ? <span className="text-red-400"> · {a.red}🔴</span> : null}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3">
            <div className="mb-2 flex items-center gap-2 text-[11px] uppercase tracking-wider text-slate-500">
              Top risky merchants (7 days) <span className="normal-case tracking-normal text-slate-600">· $group + $sort</span>
            </div>
            {!feed.stats.topRiskyMerchants.length && <p className="text-xs text-slate-500">None.</p>}
            {feed.stats.topRiskyMerchants.map((m) => (
              <div key={m.domain} className="flex items-center gap-2 text-xs">
                <span className="flex-1 truncate font-mono text-slate-300">{m.domain}</span>
                <span className="text-slate-500">{m.requests} req · {m.agents} agent{m.agents === 1 ? "" : "s"}</span>
                <span className="w-16 text-right font-mono">
                  {m.red > 0 && <span className="text-red-400">{m.red}🔴 </span>}
                  {m.yellow > 0 && <span className="text-amber-400">{m.yellow}🟡</span>}
                </span>
                <span className="w-14 text-right font-mono text-slate-400">avg {m.avgScore}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {offline && (
        <div className="rounded-lg border border-red-800 bg-red-950/60 px-4 py-2 text-sm text-red-200">
          Can&apos;t reach the Leash API: {offline}. Is MongoDB reachable and seeded? (<code>npm run seed</code>)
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

      <div className={`grid flex-1 grid-cols-1 gap-4 lg:grid-cols-[300px_minmax(0,1fr)_340px] ${tab === "live" ? "" : "hidden"}`}>
        {/* ---------- agents ---------- */}
        <section className="space-y-3">
          <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-slate-400">Agents</h2>
          {feed?.agents.map((a) => {
            const frozen = a.status === "frozen";
            return (
              <div
                key={a._id}
                className={`rounded-xl border p-4 transition-colors ${frozen ? "border-red-700 bg-red-950/40" : "border-slate-800 bg-slate-950/70"}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <Link href={`/agents/${a._id}`} className="font-semibold hover:underline">
                    🤖 {a.name}
                  </Link>
                  <span
                    className={`rounded px-2 py-0.5 text-[11px] font-bold ${frozen ? "bg-red-600 text-white" : "bg-emerald-500/20 text-emerald-300"}`}
                  >
                    {frozen ? "🧊 FROZEN" : "ACTIVE"}
                  </span>
                </div>
                {frozen && a.frozenReason && (
                  <p className="mt-2 rounded bg-red-900/50 px-2 py-1 text-xs text-red-200">{a.frozenReason}</p>
                )}
                <div className="mt-3">
                  <div className="mb-1 flex justify-between text-[11px] uppercase tracking-wider text-slate-500">
                    <span>Agent Reputation</span>
                    <span className="normal-case tracking-normal">yellow at ≥ {yellowAt(a.reputation)}</span>
                  </div>
                  <ReputationBar reputation={a.reputation} />
                </div>
                {a.mandates.map((m) => (
                  <div key={m._id} className="mt-3">
                    <div className="flex items-center gap-2 text-[11px] uppercase tracking-wider text-slate-500">
                      Intent Mandate
                      {m.fulfilled && <span className="rounded bg-emerald-500/20 px-1.5 text-emerald-300">fulfilled</span>}
                    </div>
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
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <button
                    onClick={() => action.run(`enf-${a._id}`, `/api/agents/${a._id}/enforce`, { enforce: !a.enforce })}
                    disabled={action.busy === `enf-${a._id}`}
                    title="Enforce: red requests are blocked. Off = monitor (alert-only)."
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                      a.enforce
                        ? "bg-amber-500 text-slate-950 hover:bg-amber-400"
                        : "border border-slate-700 text-slate-300 hover:bg-slate-800"
                    }`}
                  >
                    {a.enforce ? "Enforce: ON" : "Enforce: off"}
                  </button>
                  <button
                    onClick={() => action.run(`freeze-${a._id}`, `/api/agents/${a._id}/freeze`, { freeze: !frozen })}
                    disabled={action.busy === `freeze-${a._id}`}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                      frozen
                        ? "bg-slate-800 text-slate-200 hover:bg-slate-700"
                        : "border border-red-800 text-red-300 hover:bg-red-950"
                    }`}
                  >
                    {frozen ? "Unfreeze" : "Freeze card"}
                  </button>
                </div>
              </div>
            );
          })}
        </section>

        {/* ---------- live feed ---------- */}
        <section className="min-w-0">
          <h2 className="mb-3 px-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Live payment requests
          </h2>
          <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950/70">
            {!feed?.requests.length && (
              <p className="p-8 text-center text-sm text-slate-500">
                No payment requests yet. Run a demo agent: <code className="text-slate-300">npm run demo:1</code>
              </p>
            )}
            {feed?.requests.map((r) => {
              const open = expanded === r._id;
              const tint = r.risk.color === "red" ? "bg-red-950/20" : "";
              return (
                <div
                  key={r._id}
                  className={`border-b border-slate-800/80 last:border-0 ${fresh.has(r._id) ? "row-enter" : ""} ${tint}`}
                >
                  <button
                    onClick={() => setExpanded(open ? null : r._id)}
                    className="grid w-full grid-cols-[64px_110px_minmax(0,1fr)_90px_64px_140px] items-center gap-3 px-4 py-3 text-left hover:bg-slate-900/60"
                  >
                    <span className="font-mono text-xs text-slate-500">{timeOf(r.createdAt)}</span>
                    <span className="truncate text-sm font-medium">{agentName(r.agentId)}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm">
                        {r.merchant.name}{" "}
                        <span className="text-xs text-slate-500">
                          · {r.cart.length} cart line{r.cart.length === 1 ? "" : "s"}
                        </span>
                      </span>
                      <span className="block truncate font-mono text-xs text-slate-500">{r.merchant.domain}</span>
                    </span>
                    <span className="text-right font-mono text-sm">{money(r.amount)}</span>
                    <ScorePill score={r.risk.score} color={r.risk.color} />
                    <span className="flex flex-col items-end gap-1">
                      <StatusBadge status={r.status} />
                      {r.charged && <span className="text-[10px] text-emerald-400">💳 charged</span>}
                    </span>
                  </button>
                  {open && (
                    <div className="space-y-3 border-t border-slate-800 bg-slate-950 px-4 py-4">
                      <CartTable request={r} />
                      <div className="grid gap-3 text-xs text-slate-400 md:grid-cols-2">
                        <div>
                          <div className="mb-1 uppercase tracking-wider text-slate-500">
                            Agent justification <span className="text-amber-400">(untrusted)</span>
                          </div>
                          <p className="italic text-slate-300">“{r.justification}”</p>
                        </div>
                        <div>
                          <div className="mb-1 uppercase tracking-wider text-slate-500">Decision</div>
                          <span className="text-slate-200">
                            score {r.risk.score} · yellow at ≥ {r.risk.yellowAt} · red at ≥ {r.risk.redAt}
                            {r.enforced ? " · enforce ON" : " · monitor"}
                          </span>
                          {r.ticketId && <div className="mt-1 font-mono text-emerald-300">ticket {r.ticketId}</div>}
                          <Link href={`/requests/${r._id}`} className="mt-2 inline-block text-sky-300 underline">
                            Full evidence →
                          </Link>
                        </div>
                      </div>
                      <SignalList signals={r.risk.signals} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* ---------- needs attention + alerts ---------- */}
        <section className="space-y-4">
          <div>
            <h2 className="mb-3 flex items-center gap-2 px-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Needs attention
              {attention.length > 0 && (
                <span className="rounded-full bg-amber-500 px-2 text-[11px] font-bold text-slate-950">{attention.length}</span>
              )}
            </h2>
            <div className="space-y-3">
              {!attention.length && (
                <p className="rounded-xl border border-dashed border-slate-800 p-4 text-center text-sm text-slate-500">
                  Nothing waiting on a human.
                </p>
              )}
              {attention.map((r) => (
                <div
                  key={r._id}
                  className={`rounded-xl border p-4 ${r.risk.color === "red" ? "border-red-700/70 bg-red-950/30" : "border-amber-700/60 bg-amber-950/30"} ${fresh.has(r._id) ? "row-enter" : ""}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 font-semibold">
                      <span className={`h-2.5 w-2.5 rounded-full ${COLOR_DOT[r.risk.color]}`} />
                      {agentName(r.agentId)}
                    </span>
                    <ScorePill score={r.risk.score} color={r.risk.color} />
                  </div>
                  <p className="mt-1 text-sm">
                    {money(r.amount)} at {r.merchant.name}{" "}
                    <span className="font-mono text-xs text-slate-400">{r.merchant.domain}</span>
                  </p>
                  <ul className="mt-2 space-y-0.5 text-xs text-amber-100/90">
                    {r.risk.signals
                      .filter((s) => s.points > 0 || s.severity === "critical" || s.layer === "L0" || s.code === "LAYER_UNAVAILABLE")
                      .slice(0, 6)
                      .map((s, i) => (
                        <li key={i}>
                          • {s.message} {s.points > 0 && <span className="font-mono text-amber-400">(+{s.points})</span>}
                        </li>
                      ))}
                  </ul>
                  <div className="mt-3 grid grid-cols-[1fr_1fr_auto] gap-2">
                    <button
                      onClick={() => action.run(`c-${r._id}`, `/api/requests/${r._id}/decide`, { action: "clear" })}
                      disabled={!!action.busy}
                      className="rounded-lg bg-emerald-700 py-2 text-sm font-bold text-white hover:bg-emerald-600 disabled:opacity-50"
                    >
                      Clear
                    </button>
                    <button
                      onClick={() => action.run(`f-${r._id}`, `/api/requests/${r._id}/decide`, { action: "flag" })}
                      disabled={!!action.busy}
                      className="rounded-lg bg-slate-800 py-2 text-sm font-bold text-red-300 hover:bg-slate-700 disabled:opacity-50"
                    >
                      Mark suspicious
                    </button>
                    <Link href={`/requests/${r._id}`} className="grid place-items-center rounded-lg border border-slate-700 px-2 text-xs text-slate-300 hover:bg-slate-800">
                      Why?
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <FleetMemoryPanel tick={Math.floor(tick / 3)} />

          <CheckMerchant />

          <div>
            <h2 className="mb-3 px-1 text-xs font-semibold uppercase tracking-wider text-slate-400">Alerts</h2>
            <div className="space-y-2">
              {!feed?.alerts.length && (
                <p className="rounded-xl border border-dashed border-slate-800 p-4 text-center text-sm text-slate-500">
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
                        : a.severity === "medium"
                          ? "border-amber-800/60 bg-amber-950/20 text-amber-100"
                          : "border-slate-800 bg-slate-950/70 text-slate-300"
                  }`}
                >
                  <div className="flex items-center gap-2 text-[11px] uppercase tracking-wider opacity-80">
                    {a.color && <span className={`h-2 w-2 rounded-full ${COLOR_DOT[a.color]}`} />}
                    <span className="font-bold">{a.severity}</span>
                    <span className="font-mono">{timeOf(a.createdAt)}</span>
                    {a.state && a.state !== "open" && <span className="ml-auto normal-case">{a.state}</span>}
                  </div>
                  <p className="mt-0.5 break-words">
                    {a.requestId ? (
                      <Link href={`/requests/${a.requestId}`} className="hover:underline">
                        {a.message}
                      </Link>
                    ) : (
                      a.message
                    )}
                  </p>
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
    <div className="min-w-24 rounded-lg bg-slate-900/80 px-4 py-1.5 text-center ring-1 ring-slate-800">
      <div className={`font-mono text-xl font-bold ${tone}`}>{value}</div>
      <div className="text-[10px] uppercase tracking-wider text-slate-500">{label}</div>
    </div>
  );
}
