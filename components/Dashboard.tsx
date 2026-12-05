"use client";

import { useEffect, useMemo, useState } from "react";
import { money, useAction } from "./ui";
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

type GroupBy = "dept" | "platform";

export default function Dashboard() {
  const { agents: fleet, purchases, openProtectModal, resolvePurchase, select } = useBo();
  const [groupBy, setGroupBy] = useState<GroupBy>("dept");
  const [openDept, setOpenDept] = useState<string | null>("needs");
  const action = useAction();

  const held = useMemo(
    () =>
      purchases
        .filter((p) => p.status === "held")
        .map((p) => {
          const agent = fleet.find((a) => a.id === p.agentId);
          return { ...p, agent };
        }),
    [purchases, fleet],
  );

  const flags = useMemo(() => {
    const fromAgents = fleet.flatMap((a) =>
      a.recentFlags
        .filter((f) => f.severity === "warn" || f.severity === "critical")
        .map((f) => ({ ...f, agent: a })),
    );
    const fromPurchases = purchases
      .filter((p) => p.status !== "approved")
      .slice(0, 8)
      .map((p) => {
        const agent = fleet.find((a) => a.id === p.agentId);
        return {
          id: `p-${p.id}`,
          at: "Just now",
          label: `${p.status === "declined" ? "Blocked" : "Held"} ${money(p.amount)} @ ${p.merchant}`,
          severity: (p.status === "declined" ? "critical" : "warn") as "critical" | "warn",
          agent,
        };
      });
    return [...fromPurchases, ...fromAgents].slice(0, 10);
  }, [fleet, purchases]);

  const spendToday = fleet.reduce((s, a) => s + a.spent, 0);
  const protectedN = fleet.filter((a) => a.protected).length;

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

  // Soft live pulse on spend numbers
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 2400);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-5 p-6 pb-28">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--leash-navy)]">Live activity</h1>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-[var(--leash-muted)]">
            <span className="live-dot h-2 w-2 rounded-full bg-[var(--leash-ok)]" />
            What needs you, then your agents
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="rounded-[10px] bg-white px-3 py-1.5 text-center shadow-sm ring-1 ring-[var(--leash-border)]">
            <div className="font-mono text-sm font-bold text-[var(--leash-navy)] tick-pulse">{money(spendToday)}</div>
            <div className="text-[10px] uppercase tracking-wide text-[var(--leash-muted)]">Today</div>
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

      {/* 1. Needs you — first */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[var(--leash-navy)]">
              Needs you {held.length > 0 && <span className="text-[var(--leash-warn)]">({held.length})</span>}
            </h2>
            <p className="text-xs text-[var(--leash-muted)]">Held exceptions waiting for Approve or Deny</p>
          </div>
        </div>

        {!held.length ? (
          <div className="rounded-[14px] border border-dashed border-[var(--leash-border)] bg-white p-5 text-sm text-[var(--leash-muted)]">
            <p className="font-medium text-[var(--leash-navy)]">No held exceptions</p>
            <p className="mt-1 text-xs leading-relaxed">
              When Leash holds a payment for human review, it lands here. Approve to clear the charge, or Deny to
              block it. Tap an agent to open Protect settings.
            </p>
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {held.map((h) => (
              <div
                key={h.id}
                className="rounded-[14px] bg-amber-50 p-3.5 ring-1 ring-amber-200 transition-transform hover:-translate-y-0.5"
              >
                <button
                  type="button"
                  className="w-full text-left"
                  onClick={() => {
                    if (h.agent) {
                      select({ type: "agent", id: h.agent.id, name: h.agent.name });
                      openProtectModal(h.agent.id, h.agent.protected ? "settings" : "protect");
                    }
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--leash-navy)] hover:underline">
                      {h.agent?.name ?? h.agentId}
                    </span>
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800">
                      Held
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-sm text-[var(--leash-navy)]">
                    {money(h.amount)} · {h.merchant}
                  </p>
                  <p className="mt-1 text-[11px] text-amber-800">Tap to edit Protect settings</p>
                </button>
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
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 2. Flags */}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-[var(--leash-navy)]">Flags</h2>
        <div className="space-y-1.5">
          {flags.slice(0, 5).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                if (f.agent) {
                  select({ type: "agent", id: f.agent.id, name: f.agent.name });
                  openProtectModal(f.agent.id, f.agent.protected ? "settings" : "protect");
                }
              }}
              className={`flex w-full items-start gap-2 rounded-[12px] px-3 py-2.5 text-left text-sm ring-1 transition-transform hover:-translate-y-0.5 ${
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
                <span className="font-medium">{f.agent?.name ?? "Agent"}</span>
                <span className="text-[var(--leash-muted)]"> · {f.label}</span>
              </span>
            </button>
          ))}
          {!flags.length && (
            <p className="rounded-[12px] border border-dashed border-[var(--leash-border)] bg-white p-4 text-center text-xs text-[var(--leash-muted)]">
              No active flags. Spend ticks will surface warnings here.
            </p>
          )}
        </div>
      </section>

      {/* 3. Agents — grouped, interactive */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[var(--leash-navy)]">Agents</h2>
          <div className="flex rounded-[10px] bg-white p-0.5 ring-1 ring-[var(--leash-border)]">
            {(
              [
                ["dept", "By department"],
                ["platform", "By platform"],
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

        <div className="space-y-2">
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
                  className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-[var(--leash-canvas)]/60"
                >
                  <span className="h-3 w-3 rounded-full" style={{ background: g.color }} />
                  <span className="min-w-0 flex-1 font-semibold text-[var(--leash-navy)]">{g.name}</span>
                  <span className="font-mono text-xs text-[var(--leash-muted)]">
                    {money(spent)} / {money(budget)}
                  </span>
                  <span className="text-[11px] text-[var(--leash-muted)]">
                    {prot}/{g.agents.length} protected
                  </span>
                  <span className="text-[var(--leash-muted)]">{open ? "▾" : "▸"}</span>
                </button>
                {open && (
                  <div className="grid gap-2 border-t border-[var(--leash-border)] bg-[var(--leash-canvas)]/40 p-3 sm:grid-cols-2">
                    {g.agents.map((a, i) => (
                      <AgentChip key={a.id} agent={a} delay={i * 40} />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function AgentChip({ agent, delay }: { agent: FleetAgent; delay: number }) {
  const { openProtectModal, select, setMapView } = useBo();
  const pct = Math.min(100, Math.round((agent.spent / Math.max(1, agent.budget)) * 100));
  const dept = DEPTS.find((d) => d.id === agent.deptId);

  return (
    <button
      type="button"
      style={{ animationDelay: `${delay}ms` }}
      className="agent-pop group flex flex-col gap-2 rounded-[12px] bg-white p-3 text-left shadow-sm ring-1 ring-[var(--leash-border)] transition-transform hover:-translate-y-0.5 hover:ring-[var(--leash-blue)]"
      onClick={() => {
        select({ type: "agent", id: agent.id, name: agent.name });
        setMapView({ level: "dept", deptId: agent.deptId as DeptId });
        openProtectModal(agent.id, agent.protected ? "settings" : "protect");
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-semibold text-[var(--leash-navy)] group-hover:text-[var(--leash-blue)]">
            {agent.name}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
            <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium ${PLATFORM_TINT[agent.platform]}`}>
              {PLATFORM_LABEL[agent.platform]}
            </span>
            {dept && <span className="text-[10px] text-[var(--leash-muted)]">{dept.name}</span>}
          </div>
        </div>
        <span
          className={`shrink-0 text-[10px] font-bold ${
            agent.protected ? "text-[var(--leash-ok)]" : "text-[var(--leash-muted)]"
          }`}
        >
          {agent.protected ? "PROTECTED" : "OPEN"}
        </span>
      </div>
      <div>
        <div className="mb-1 flex justify-between font-mono text-[11px] text-[var(--leash-muted)]">
          <span>{money(agent.spent)}</span>
          <span>{money(agent.budget)}</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-[var(--leash-canvas)]">
          <div
            className="h-full rounded-full transition-[width] duration-500 ease-out"
            style={{
              width: `${pct}%`,
              background: agent.protected ? "var(--leash-blue)" : "#94a3b8",
            }}
          />
        </div>
      </div>
      {agent.recentFlags[0] && (
        <p className="truncate text-[10px] text-[var(--leash-warn)]">{agent.recentFlags[0].label}</p>
      )}
    </button>
  );
}
