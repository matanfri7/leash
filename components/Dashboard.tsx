"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Agent, Alert, PaymentRequest } from "@/lib/types";
import { money, ScorePill, SignalList, StatusBadge, timeOf, TrustBar, useAction } from "./ui";
import { useBo } from "@/components/shell/BoContext";
import { DEPTS } from "@/lib/demo/fleet";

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
  const { agents: fleet, purchases, openProtectModal, resolvePurchase, select } = useBo();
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
    const t = setInterval(tick, 2000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, []);

  // Demo registry overlay: always tick from fleet/purchases so Live activity isn't stuck at $0
  const live = useMemo(() => {
    const spendToday = fleet.reduce((s, a) => s + a.spent, 0);
    const approved = purchases.filter((p) => p.status === "approved").length;
    const held = purchases.filter((p) => p.status === "held").length;
    const declined = purchases.filter((p) => p.status === "declined").length;
    const apiSpend = feed?.stats.spendToday ?? 0;
    const useDemo = !feed || apiSpend === 0 || offline !== null;
    return {
      useDemo,
      stats: useDemo
        ? { spendToday, approved, held, declined }
        : {
            spendToday: Math.max(apiSpend, spendToday),
            approved: Math.max(feed?.stats.approved ?? 0, approved),
            held: Math.max(feed?.stats.held ?? 0, held),
            declined: Math.max(feed?.stats.declined ?? 0, declined),
          },
      agents: fleet.map((a) => ({
        _id: a.id,
        name: a.name,
        trust: a.settings.requireReviewAbove > 0 ? 72 : 88,
        status: a.status === "idle" ? ("active" as const) : a.status,
        mandates: [
          {
            _id: `m-${a.id}`,
            task: a.channel,
            budget: a.budget,
            spent: a.spent,
            remaining: Math.max(0, a.budget - a.spent),
          },
        ],
        protected: a.protected,
        deptId: a.deptId,
      })),
      requests: purchases.map((p) => {
        const agent = fleet.find((a) => a.id === p.agentId);
        return {
          _id: p.id,
          agentId: p.agentId,
          agentName: agent?.name ?? p.agentId,
          amount: p.amount,
          merchant: { name: p.merchant },
          status:
            p.status === "approved"
              ? ("approved" as const)
              : p.status === "held"
                ? ("pending_review" as const)
                : ("declined" as const),
          createdAt: p.at,
          justification: `${agent?.name ?? "Agent"} purchase via ${p.merchant}`,
          risk: {
            score: p.status === "declined" ? 92 : p.status === "held" ? 61 : 18,
            decision:
              p.status === "declined" ? ("decline" as const) : p.status === "held" ? ("review" as const) : ("approve" as const),
            signals:
              p.status === "approved"
                ? [
                    {
                      layer: "L1" as const,
                      code: "OK",
                      points: 0,
                      severity: "info" as const,
                      message: "Within mandate",
                    },
                  ]
                : p.status === "held"
                  ? [
                      {
                        layer: "L3" as const,
                        code: "HOLD",
                        points: 40,
                        severity: "medium" as const,
                        message: "Needs human review",
                      },
                    ]
                  : [
                      {
                        layer: "L4" as const,
                        code: "BLOCK",
                        points: 90,
                        severity: "critical" as const,
                        message: "Blocked by policy",
                      },
                    ],
          },
        };
      }),
    };
  }, [fleet, purchases, feed, offline]);

  const pending = live.requests.filter((r) => r.status === "pending_review");
  const apiPending = feed?.requests.filter((r) => r.status === "pending_review") ?? [];
  const showApiFeed = !live.useDemo && (feed?.requests.length ?? 0) > 0;
  const allFrozen = fleet.length > 0 && fleet.every((a) => a.status === "frozen");

  useEffect(() => {
    const ids = live.requests.map((r) => r._id);
    if (seen.current) {
      const newIds = ids.filter((id) => !seen.current!.has(id));
      if (newIds.length) {
        setFresh((prev) => new Set([...prev, ...newIds]));
        const newest = live.requests.find((r) => newIds.includes(r._id));
        if (newest && newest.status !== "approved") setExpanded(newest._id);
      }
    }
    seen.current = new Set([...(seen.current ?? []), ...ids]);
  }, [live.requests]);

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col gap-4 p-6 pb-28">
      <header className="flex flex-wrap items-center gap-4 rounded-[12px] bg-white px-5 py-3 shadow-sm ring-1 ring-[var(--leash-border)]">
        <div className="min-w-[160px]">
          <h1 className="text-lg font-bold text-[var(--leash-navy)]">Live activity</h1>
          <p className="flex items-center gap-1.5 text-xs text-[var(--leash-muted)]">
            <span className="live-dot h-2 w-2 rounded-full bg-[var(--leash-ok)]" />
            {live.useDemo ? "demo registry ticking" : "watching spend"}
          </p>
        </div>
        <div className="flex flex-1 flex-wrap justify-center gap-2">
          <Stat label="Today" value={money(live.stats.spendToday)} />
          <Stat label="Approved" value={live.stats.approved} tone="text-[var(--leash-ok)]" />
          <Stat label="Held" value={live.stats.held} tone="text-[var(--leash-warn)]" />
          <Stat label="Blocked" value={live.stats.declined} tone="text-[var(--leash-danger)]" />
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
        <div className="rounded-[12px] bg-amber-50 px-4 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
          API offline ({offline}). Showing live demo registry instead.
        </div>
      )}

      <div className="grid flex-1 grid-cols-1 gap-4 lg:grid-cols-[260px_minmax(0,1fr)_300px]">
        <section className="space-y-2">
          <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-[var(--leash-muted)]">Agents</h2>
          {live.agents.map((a) => {
            const frozen = a.status === "frozen";
            const dept = DEPTS.find((d) => d.id === a.deptId);
            return (
              <div
                key={a._id}
                className={`rounded-[12px] bg-white p-3 shadow-sm ring-1 ${frozen ? "ring-rose-300" : "ring-[var(--leash-border)]"}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--leash-navy)]">{a.name}</span>
                  <span className={`text-[10px] font-bold ${frozen ? "text-rose-600" : "text-[var(--leash-ok)]"}`}>
                    {frozen ? "FROZEN" : a.protected ? "PROTECTED" : "OPEN"}
                  </span>
                </div>
                {dept && <p className="mt-0.5 text-[10px] text-[var(--leash-muted)]">{dept.name}</p>}
                <div className="mt-2">
                  <TrustBar trust={a.trust} />
                </div>
                {a.mandates[0] && (
                  <p className="mt-2 font-mono text-xs text-[var(--leash-muted)]">
                    {money(a.mandates[0].spent)} / {money(a.mandates[0].budget)}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => openProtectModal(a._id, a.protected ? "settings" : "protect")}
                  className="mt-2 w-full rounded-[9px] border border-[var(--leash-border)] py-1.5 text-xs font-semibold text-[var(--leash-navy)]"
                >
                  {a.protected ? "Protect settings" : "Protect"}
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
            {showApiFeed
              ? feed!.requests.map((r) => {
                  const open = expanded === r._id;
                  const critical = r.risk.signals.some((s) => s.severity === "critical");
                  const agentName = feed!.agents.find((a) => a._id === r.agentId)?.name ?? r.agentId;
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
                        <span className="truncate text-sm font-medium text-[var(--leash-navy)]">{agentName}</span>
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
                })
              : live.requests.map((r) => {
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
                        <span className="truncate text-sm font-medium text-[var(--leash-navy)]">{r.agentName}</span>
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
            {!live.requests.length && !feed?.requests.length && (
              <p className="p-8 text-center text-sm text-[var(--leash-muted)]">Quiet. Waiting for spend ticks…</p>
            )}
          </div>
        </section>

        <section className="space-y-3">
          <div className="px-1">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--leash-muted)]">
              Needs you{" "}
              {(showApiFeed ? apiPending : pending).length > 0 &&
                `(${(showApiFeed ? apiPending : pending).length})`}
            </h2>
            <p className="mt-0.5 text-[11px] text-[var(--leash-muted)]">
              Held exceptions waiting for Approve or Deny
            </p>
          </div>
          {!(showApiFeed ? apiPending : pending).length && (
            <div className="rounded-[12px] border border-dashed border-[var(--leash-border)] bg-white p-4 text-sm text-[var(--leash-muted)]">
              <p className="font-medium text-[var(--leash-navy)]">No held exceptions</p>
              <p className="mt-1 text-xs leading-relaxed">
                When Leash holds a payment for human review, it shows up here. Approve to let the
                charge clear, or Deny to block it. Click the agent name to open Protect settings.
              </p>
            </div>
          )}
          {(showApiFeed ? apiPending : pending).map((r) => {
            const name =
              "agentName" in r
                ? (r as { agentName: string }).agentName
                : (feed?.agents.find((a) => a._id === r.agentId)?.name ?? r.agentId);
            const fleetAgent = fleet.find((a) => a.id === r.agentId || a.beId === r.agentId);
            return (
              <div key={r._id} className="rounded-[12px] bg-amber-50 p-3 ring-1 ring-amber-200">
                <button
                  type="button"
                  className="w-full text-left"
                  onClick={() => {
                    if (fleetAgent) {
                      select({ type: "agent", id: fleetAgent.id, name: fleetAgent.name });
                      openProtectModal(fleetAgent.id, fleetAgent.protected ? "settings" : "protect");
                    }
                  }}
                >
                  <div className="font-semibold text-[var(--leash-navy)] hover:underline">{name}</div>
                  <p className="text-sm">
                    {money(r.amount)} · {r.merchant.name}
                  </p>
                  <p className="mt-1 text-[11px] text-amber-800">Held for review. Click to edit Protect settings.</p>
                </button>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (showApiFeed) {
                        action.run(`a-${r._id}`, `/api/requests/${r._id}/decide`, { action: "approve" });
                      } else {
                        resolvePurchase(r._id, "approved");
                      }
                    }}
                    className="rounded-[9px] bg-[var(--leash-ok)] py-2 text-xs font-bold text-white"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (showApiFeed) {
                        action.run(`d-${r._id}`, `/api/requests/${r._id}/decide`, { action: "deny" });
                      } else {
                        resolvePurchase(r._id, "declined");
                      }
                    }}
                    className="rounded-[9px] bg-white py-2 text-xs font-bold text-rose-600 ring-1 ring-[var(--leash-border)]"
                  >
                    Deny
                  </button>
                </div>
              </div>
            );
          })}
          <h2 className="px-1 pt-2 text-xs font-semibold uppercase tracking-wide text-[var(--leash-muted)]">Alerts</h2>
          {live.useDemo
            ? purchases
                .filter((p) => p.status !== "approved")
                .slice(0, 6)
                .map((p) => {
                  const agent = fleet.find((a) => a.id === p.agentId);
                  return (
                    <div
                      key={p.id}
                      className={`rounded-[12px] px-3 py-2 text-sm ring-1 ${
                        p.status === "declined"
                          ? `bg-rose-50 text-rose-800 ring-rose-200 ${fresh.has(p.id) ? "flash-red" : ""}`
                          : "bg-amber-50 text-amber-900 ring-amber-200"
                      }`}
                    >
                      {p.status === "declined" ? "Blocked" : "Held"} {money(p.amount)} · {agent?.name ?? p.agentId} @{" "}
                      {p.merchant}
                    </div>
                  );
                })
            : feed?.alerts.map((a: Alert) => (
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
