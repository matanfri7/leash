"use client";

import { useMemo, useState } from "react";
import { money, timeOf, useAction } from "./ui";
import { useBo } from "@/components/shell/BoContext";
import { DEPTS, type AgentPlatform, type DeptId, type FleetAgent } from "@/lib/demo/fleet";

const PLATFORM_LABEL: Record<AgentPlatform, string> = {
  claude: "Claude",
  chatgpt: "ChatGPT",
  grok: "Grok",
};

const PLATFORM_TINT: Record<AgentPlatform, string> = {
  claude: "bg-[#f5efe6] text-[#8B5E3C]",
  chatgpt: "bg-[#e8f5ef] text-[#0f9f6e]",
  grok: "bg-[#efe9ff] text-[#6d28d9]",
};

const HOLD_REASONS = [
  "Over daily pacing vs mandate",
  "New merchant domain, needs human eyes",
  "Amount above review threshold",
  "Vendor mismatch vs NetSuite",
  "Lookalike domain risk",
];

type GroupBy = "dept" | "platform";

function holdReason(id: string, merchant: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h + id.charCodeAt(i) * (i + 1)) % 997;
  if (merchant.includes("lookalike") || merchant.includes(".ru")) return "Lookalike / risky domain";
  return HOLD_REASONS[h % HOLD_REASONS.length]!;
}

export default function Dashboard() {
  const { agents: fleet, purchases, openProtectModal, resolvePurchase, select, spendToday } = useBo();
  const [groupBy, setGroupBy] = useState<GroupBy>("dept");
  const [openDept, setOpenDept] = useState<string | null>("marketing");
  const action = useAction();

  const held = useMemo(() => {
    const rows = purchases
      .filter((p) => p.status === "held")
      .map((p) => {
        const agent = fleet.find((a) => a.id === p.agentId);
        const dept = agent ? DEPTS.find((d) => d.id === agent.deptId) : undefined;
        const critical =
          p.amount >= 500 ||
          /lookalike|\.ru|giftcard/i.test(p.merchant) ||
          !!agent?.recentFlags.some((f) => f.severity === "critical");
        return {
          ...p,
          agent,
          dept,
          reason: holdReason(p.id, p.merchant),
          remaining: agent ? Math.max(0, agent.budget - agent.spent) : 0,
          critical,
          priority: critical ? 0 : p.amount >= 250 ? 1 : 2,
        };
      });
    // Critical first, then higher amounts
    return rows.sort((a, b) => a.priority - b.priority || b.amount - a.amount);
  }, [purchases, fleet]);

  const flags = useMemo(() => {
    const critical = fleet.flatMap((a) =>
      a.recentFlags
        .filter((f) => f.severity === "critical")
        .map((f) => ({ ...f, agent: a, kind: "policy" as const })),
    );
    const warn = fleet.flatMap((a) =>
      a.recentFlags
        .filter((f) => f.severity === "warn")
        .map((f) => ({ ...f, agent: a, kind: "policy" as const })),
    );
    const fromPurchases = purchases
      .filter((p) => p.status === "declined")
      .slice(0, 4)
      .map((p) => {
        const agent = fleet.find((a) => a.id === p.agentId);
        return {
          id: `p-${p.id}`,
          at: timeOf(p.at),
          label: `Blocked ${money(p.amount)} @ ${p.merchant}`,
          severity: "critical" as const,
          agent,
          kind: "block" as const,
        };
      });
    return {
      critical: [...fromPurchases, ...critical].slice(0, 4),
      warn: warn.slice(0, 4),
    };
  }, [fleet, purchases]);

  const protectedN = fleet.filter((a) => a.protected).length;
  const heldN = held.length;

  const groups = useMemo(() => {
    if (groupBy === "platform") {
      return (["claude", "chatgpt", "grok"] as AgentPlatform[]).map((id) => ({
        id,
        name: PLATFORM_LABEL[id],
        color: id === "claude" ? "#8B5E3C" : id === "chatgpt" ? "#0f9f6e" : "#6d28d9",
        agents: fleet.filter((a) => a.platform === id),
      }));
    }
    return DEPTS.map((d) => ({
      id: d.id,
      name: d.name,
      color: d.color,
      agents: fleet.filter((a) => a.deptId === d.id),
    }));
  }, [fleet, groupBy]);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 p-6 pb-28">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--leash-navy)]">Live activity</h1>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-[var(--leash-muted)]">
            <span className="live-dot h-2 w-2 rounded-full bg-[var(--leash-ok)]" />
            Exceptions beside your agents
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="rounded-[10px] bg-white px-3 py-1.5 text-center shadow-sm ring-1 ring-[var(--leash-border)]">
            <div className="font-mono text-sm font-bold text-[var(--leash-navy)]">{money(Math.round(spendToday))}</div>
            <div className="text-[10px] uppercase tracking-wide text-[var(--leash-muted)]">Today</div>
          </div>
          <div className="rounded-[10px] bg-white px-3 py-1.5 text-center shadow-sm ring-1 ring-[var(--leash-border)]">
            <div className="font-mono text-sm font-bold text-[var(--leash-warn)]">{heldN}</div>
            <div className="text-[10px] uppercase tracking-wide text-[var(--leash-muted)]">Held</div>
          </div>
          <div className="rounded-[10px] bg-white px-3 py-1.5 text-center shadow-sm ring-1 ring-[var(--leash-border)]">
            <div className="font-mono text-sm font-bold text-[var(--leash-ok)]">
              {protectedN}/{fleet.length}
            </div>
            <div className="text-[10px] uppercase tracking-wide text-[var(--leash-muted)]">Protected</div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (confirm("Freeze every payment agent now?")) action.run("kill", "/api/kill-switch");
            }}
            className="rounded-[10px] bg-[var(--leash-danger)] px-3 py-2 text-xs font-bold text-white"
          >
            Stop all
          </button>
        </div>
      </header>

      {/* Two columns: Needs you + flags | Agents */}
      <div className="grid min-h-0 flex-1 gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
        {/* LEFT: Needs you + Flags */}
        <div className="flex min-h-0 flex-col gap-4">
          <section className="flex min-h-0 flex-col gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[var(--leash-navy)]">
                Needs you {held.length > 0 && <span className="text-[var(--leash-warn)]">({held.length})</span>}
              </h2>
              <p className="text-xs text-[var(--leash-muted)]">Held exceptions with full context</p>
            </div>

            {!held.length ? (
              <div className="rounded-[14px] border border-dashed border-[var(--leash-border)] bg-white p-5 text-sm text-[var(--leash-muted)]">
                <p className="font-medium text-[var(--leash-navy)]">No held exceptions</p>
                <p className="mt-1 text-xs leading-relaxed">
                  When Leash holds a payment for review, details show here: merchant, reason, mandate room, and
                  Approve or Deny.
                </p>
              </div>
            ) : (
              <div className="max-h-[48vh] space-y-2.5 overflow-y-auto pr-1">
                {held.map((h) => (
                  <article
                    key={h.id}
                    className="rounded-[14px] bg-white p-3.5 shadow-sm ring-1 ring-amber-200/80"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        className="min-w-0 text-left"
                        onClick={() => {
                          if (h.agent) {
                            select({ type: "agent", id: h.agent.id, name: h.agent.name });
                            openProtectModal(h.agent.id, h.agent.protected ? "settings" : "protect");
                          }
                        }}
                      >
                        <div className="font-semibold text-[var(--leash-navy)] hover:underline">
                          {h.agent?.name ?? h.agentId}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          {h.agent && (
                            <span
                              className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium ${PLATFORM_TINT[h.agent.platform]}`}
                            >
                              {PLATFORM_LABEL[h.agent.platform]}
                            </span>
                          )}
                          {h.dept && (
                            <span className="text-[10px] font-medium" style={{ color: h.dept.color }}>
                              {h.dept.name}
                            </span>
                          )}
                          <span className="font-mono text-[10px] text-[var(--leash-muted)]">{timeOf(h.at)}</span>
                        </div>
                      </button>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          h.critical
                            ? "bg-rose-100 text-rose-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {h.critical ? "Critical" : "Held"}
                      </span>
                    </div>

                    <div className="mt-2.5 grid grid-cols-2 gap-2 rounded-[10px] bg-[var(--leash-canvas)] px-2.5 py-2 text-xs">
                      <div>
                        <div className="text-[10px] uppercase tracking-wide text-[var(--leash-muted)]">Amount</div>
                        <div className="font-mono font-semibold text-[var(--leash-navy)]">{money(h.amount)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase tracking-wide text-[var(--leash-muted)]">Merchant</div>
                        <div className="truncate font-medium text-[var(--leash-navy)]">{h.merchant}</div>
                      </div>
                      <div className="col-span-2">
                        <div className="text-[10px] uppercase tracking-wide text-[var(--leash-muted)]">Why held</div>
                        <div className="text-[var(--leash-navy)]">{h.reason}</div>
                      </div>
                      <div className="col-span-2 flex justify-between border-t border-[var(--leash-border)] pt-1.5">
                        <span className="text-[10px] text-[var(--leash-muted)]">Mandate remaining</span>
                        <span className="font-mono text-[11px] font-semibold text-[var(--leash-navy)]">
                          {money(Math.round(h.remaining))}
                        </span>
                      </div>
                    </div>

                    <div className="mt-2.5 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => resolvePurchase(h.id, "approved")}
                        className="rounded-[9px] bg-[var(--leash-ok)] py-2 text-xs font-bold text-white"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => resolvePurchase(h.id, "declined")}
                        className="rounded-[9px] bg-white py-2 text-xs font-bold text-rose-600 ring-1 ring-[var(--leash-border)]"
                      >
                        Deny
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-2">
            <h2 className="text-sm font-semibold text-[var(--leash-navy)]">Flags</h2>
            {flags.critical.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-rose-700">Critical</div>
                {flags.critical.map((f) => (
                  <FlagRow key={f.id} f={f} />
                ))}
              </div>
            )}
            {flags.warn.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-amber-700">Warnings</div>
                {flags.warn.map((f) => (
                  <FlagRow key={f.id} f={f} />
                ))}
              </div>
            )}
            {!flags.critical.length && !flags.warn.length && (
              <p className="rounded-[12px] border border-dashed border-[var(--leash-border)] bg-white p-3 text-xs text-[var(--leash-muted)]">
                No active flags.
              </p>
            )}
          </section>
        </div>

        {/* RIGHT: Agents */}
        <section className="flex min-h-0 flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[var(--leash-navy)]">Agents</h2>
              <p className="text-xs text-[var(--leash-muted)]">Group and open Protect</p>
            </div>
            <div className="flex rounded-[10px] bg-white p-0.5 ring-1 ring-[var(--leash-border)]">
              {(
                [
                  ["dept", "Dept"],
                  ["platform", "Platform"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setGroupBy(id)}
                  className={`rounded-[8px] px-2.5 py-1 text-[11px] font-medium ${
                    groupBy === id
                      ? "bg-[var(--leash-navy)] text-white"
                      : "text-[var(--leash-muted)] hover:text-[var(--leash-navy)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[70vh] space-y-2 overflow-y-auto pr-1">
            {groups.map((g) => {
              if (!g.agents.length) return null;
              const open = openDept === g.id;
              const spent = g.agents.reduce((s, a) => s + a.spent, 0);
              const budget = g.agents.reduce((s, a) => s + a.budget, 0);
              const prot = g.agents.filter((a) => a.protected).length;
              return (
                <div
                  key={g.id}
                  className="overflow-hidden rounded-[14px] bg-white shadow-sm ring-1 ring-[var(--leash-border)]"
                >
                  <button
                    type="button"
                    onClick={() => setOpenDept(open ? null : g.id)}
                    className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left hover:bg-[var(--leash-canvas)]/60"
                  >
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: g.color }} />
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--leash-navy)]">
                      {g.name}
                    </span>
                    <span className="font-mono text-[10px] text-[var(--leash-muted)]">
                      {money(Math.round(spent))}
                    </span>
                    <span className="text-[10px] text-[var(--leash-muted)]">
                      {prot}/{g.agents.length}
                    </span>
                    <span className="text-[var(--leash-muted)]">{open ? "▾" : "▸"}</span>
                  </button>
                  {open && (
                    <div className="space-y-1.5 border-t border-[var(--leash-border)] bg-[var(--leash-canvas)]/40 p-2">
                      {g.agents.map((a, i) => (
                        <AgentChip key={a.id} agent={a} delay={i * 30} />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}

function FlagRow({
  f,
}: {
  f: {
    id: string;
    at: string;
    label: string;
    severity: "critical" | "warn" | "info";
    agent?: FleetAgent;
  };
}) {
  const { openProtectModal, select } = useBo();
  return (
    <button
      type="button"
      onClick={() => {
        if (f.agent) {
          select({ type: "agent", id: f.agent.id, name: f.agent.name });
          openProtectModal(f.agent.id, f.agent.protected ? "settings" : "protect");
        }
      }}
      className={`flex w-full items-start gap-2 rounded-[12px] px-3 py-2 text-left text-sm ring-1 ${
        f.severity === "critical"
          ? "bg-rose-50 text-rose-900 ring-rose-200"
          : "bg-amber-50/80 text-amber-950 ring-amber-200"
      }`}
    >
      <span
        className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
          f.severity === "critical" ? "bg-rose-500" : "bg-amber-500"
        }`}
      />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="font-medium">{f.agent?.name ?? "Agent"}</span>
          <span className="text-[10px] text-[var(--leash-muted)]">{f.at}</span>
        </span>
        <span className="mt-0.5 block text-xs opacity-90">{f.label}</span>
      </span>
    </button>
  );
}

function AgentChip({ agent, delay }: { agent: FleetAgent; delay: number }) {
  const { openProtectModal, select, setMapView } = useBo();
  const pct = Math.min(100, Math.round((agent.spent / Math.max(1, agent.budget)) * 100));

  return (
    <button
      type="button"
      style={{ animationDelay: `${delay}ms` }}
      className="agent-pop group flex w-full items-center gap-3 rounded-[10px] bg-white px-2.5 py-2 text-left shadow-sm ring-1 ring-[var(--leash-border)] transition-transform hover:-translate-y-0.5 hover:ring-[var(--leash-blue)]"
      onClick={() => {
        select({ type: "agent", id: agent.id, name: agent.name });
        setMapView({ level: "dept", deptId: agent.deptId as DeptId });
        openProtectModal(agent.id, agent.protected ? "settings" : "protect");
      }}
    >
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold text-[var(--leash-navy)] group-hover:text-[var(--leash-blue)]">
          {agent.name}
        </div>
        <div className="mt-0.5 flex items-center gap-1.5">
          <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium ${PLATFORM_TINT[agent.platform]}`}>
            {PLATFORM_LABEL[agent.platform]}
          </span>
          <span
            className={`text-[10px] font-bold ${agent.protected ? "text-[var(--leash-ok)]" : "text-[var(--leash-muted)]"}`}
          >
            {agent.protected ? "PROTECTED" : "OPEN"}
          </span>
        </div>
      </div>
      <div className="w-20 shrink-0">
        <div className="mb-0.5 text-right font-mono text-[10px] text-[var(--leash-muted)]">
          {money(Math.round(agent.spent))}
        </div>
        <div className="h-1 overflow-hidden rounded-full bg-[var(--leash-canvas)]">
          <div
            className="h-full rounded-full"
            style={{
              width: `${pct}%`,
              background: agent.protected ? "var(--leash-blue)" : "#94a3b8",
            }}
          />
        </div>
      </div>
    </button>
  );
}
