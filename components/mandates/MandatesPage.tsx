"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ChannelLogo } from "@/components/brand/ChannelLogos";
import { ServiceLogo } from "@/components/brand/ServiceLogos";
import { useBo } from "@/components/shell/BoContext";
import {
  CHANNEL_LABEL,
  DEPTS,
  PLATFORM_LABEL,
  agentsInDept,
  deptSpend,
  type DeptId,
  type FleetAgent,
} from "@/lib/demo/fleet";
import { money } from "@/components/ui";

export default function MandatesPage() {
  const { agents, select, openProtectModal, setMapView } = useBo();
  const [deptId, setDeptId] = useState<DeptId | null>(null);
  const [agentId, setAgentId] = useState<string | null>(null);

  const agent = useMemo(
    () => (agentId ? agents.find((a) => a.id === agentId) ?? null : null),
    [agents, agentId],
  );

  if (agent) {
    return (
      <AgentBudgetDetail
        agent={agent}
        onBack={() => setAgentId(null)}
        onProtect={() => openProtectModal(agent.id, agent.protected ? "unprotect" : "protect")}
        onSettings={() => openProtectModal(agent.id, "settings")}
        onSelect={() => select({ type: "agent", id: agent.id, name: agent.name })}
      />
    );
  }

  if (deptId) {
    const dept = DEPTS.find((d) => d.id === deptId)!;
    const list = agentsInDept(agents, deptId);
    const stats = deptSpend(agents, deptId);
    return (
      <div className="mx-auto w-full max-w-3xl space-y-5 p-6">
        <button
          type="button"
          onClick={() => setDeptId(null)}
          className="text-sm font-medium text-[var(--leash-blue)] hover:underline"
        >
          ← All departments
        </button>
        <header>
          <h1 className="text-3xl font-bold text-[var(--leash-navy)]">{dept.name}</h1>
          <p className="mt-1 text-sm text-[var(--leash-muted)]">
            {money(stats.spent)} / {money(stats.budget)} · {stats.protected}/{stats.total} protected
          </p>
        </header>
        <div className="space-y-3">
          {list.map((a) => (
            <AgentRow
              key={a.id}
              agent={a}
              onOpen={() => {
                setAgentId(a.id);
                select({ type: "agent", id: a.id, name: a.name });
              }}
              onProtect={() => openProtectModal(a.id, a.protected ? "unprotect" : "protect")}
            />
          ))}
        </div>
        <button
          type="button"
          onClick={() => {
            setMapView({ level: "dept", deptId });
            select({ type: "dept", id: deptId, name: dept.name });
          }}
          className="text-sm font-semibold text-[var(--leash-blue)] hover:underline"
        >
          Open on Home map →
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-6">
      <header>
        <h1 className="text-3xl font-bold text-[var(--leash-navy)]">Budgets</h1>
        <p className="mt-1 text-sm text-[var(--leash-muted)]">
          Department wallets → agents → protection settings.
        </p>
      </header>
      <div className="space-y-3">
        {DEPTS.map((d) => {
          const stats = deptSpend(agents, d.id);
          const pct = Math.min(100, (stats.spent / Math.max(1, stats.budget)) * 100);
          return (
            <div
              key={d.id}
              role="button"
              tabIndex={0}
              onClick={() => {
                setDeptId(d.id);
                select({ type: "dept", id: d.id, name: d.name });
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setDeptId(d.id);
                }
              }}
              className="w-full cursor-pointer rounded-[12px] bg-white p-4 text-left shadow-sm ring-1 ring-[var(--leash-border)] hover:ring-[var(--leash-blue)]"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: d.color }} />
                  <div>
                    <div className="font-semibold text-[var(--leash-navy)]">{d.name}</div>
                    <div className="text-xs text-[var(--leash-muted)]">{d.blurb}</div>
                  </div>
                </div>
                <div className="text-right text-xs text-[var(--leash-muted)]">
                  {stats.protected}/{stats.total} protected
                </div>
              </div>
              <div className="mt-3 flex justify-between font-mono text-sm text-[var(--leash-navy)]">
                <span>{money(stats.spent)}</span>
                <span className="text-[var(--leash-muted)]">{money(stats.budget)}</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--leash-canvas)]">
                <div className="h-full rounded-full bg-[var(--leash-blue)]" style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AgentRow({
  agent,
  onOpen,
  onProtect,
}: {
  agent: FleetAgent;
  onOpen: () => void;
  onProtect: () => void;
}) {
  const pct = Math.min(100, (agent.spent / Math.max(1, agent.budget)) * 100);
  return (
    <div className="rounded-[12px] bg-white p-3 shadow-sm ring-1 ring-[var(--leash-border)]">
      <div className="flex items-center gap-2">
        <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <ChannelLogo kind={agent.channel} size={28} />
          <div className="min-w-0">
            <div className="truncate font-semibold text-[var(--leash-navy)] hover:underline">{agent.name}</div>
            <div className="flex items-center gap-1 text-xs text-[var(--leash-muted)]">
              <ServiceLogo kind={agent.platform} size={12} />
              {PLATFORM_LABEL[agent.platform]} · {CHANNEL_LABEL[agent.channel]}
            </div>
          </div>
        </button>
        <Link
          href={`/agents/${agent.id}`}
          className="shrink-0 rounded-[9px] bg-[var(--leash-navy)] px-2.5 py-1 text-[11px] font-semibold text-white"
        >
          Detail
        </Link>
        <button
          type="button"
          onClick={onProtect}
          className={`shrink-0 rounded-[9px] px-2.5 py-1 text-[11px] font-bold ${
            agent.protected
              ? "bg-[var(--leash-blue)] text-white"
              : "bg-[var(--leash-canvas)] text-[var(--leash-muted)] ring-1 ring-[var(--leash-border)]"
          }`}
        >
          {agent.protected ? "Protected" : "Unprotected"}
        </button>
      </div>
      <div className="mt-2 flex items-center justify-between gap-2 font-mono text-xs">
        <span className="text-[var(--leash-navy)]">{money(Math.round(agent.spent))}</span>
        <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--leash-canvas)]">
          <div className="h-full rounded-full bg-[var(--leash-blue)]" style={{ width: `${pct}%` }} />
        </div>
        <span className="text-[var(--leash-muted)]">{money(agent.budget)}</span>
      </div>
    </div>
  );
}

function AgentBudgetDetail({
  agent,
  onBack,
  onProtect,
  onSettings,
  onSelect,
}: {
  agent: FleetAgent;
  onBack: () => void;
  onProtect: () => void;
  onSettings: () => void;
  onSelect: () => void;
}) {
  const pct = Math.min(100, (agent.spent / Math.max(1, agent.budget)) * 100);
  const s = agent.settings;

  return (
    <div className="mx-auto w-full max-w-2xl space-y-5 p-6">
      <button type="button" onClick={onBack} className="text-sm font-medium text-[var(--leash-blue)] hover:underline">
        ← Back
      </button>
      <header className="flex items-start gap-3 rounded-[12px] bg-white p-5 shadow-sm ring-1 ring-[var(--leash-border)]">
        <ChannelLogo kind={agent.channel} size={44} />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold text-[var(--leash-navy)]">{agent.name}</h1>
          <p className="mt-1 flex items-center gap-1 text-sm text-[var(--leash-muted)]">
            <ServiceLogo kind={agent.platform} size={14} />
            Runs on {agent.platform} · {CHANNEL_LABEL[agent.channel]}
          </p>
          <div className="mt-3 font-mono text-sm">
            {money(agent.spent)} / {money(agent.budget)}
          </div>
          <div className="mt-2 h-2 max-w-xs overflow-hidden rounded-full bg-[var(--leash-canvas)]">
            <div className="h-full rounded-full bg-[var(--leash-blue)]" style={{ width: `${pct}%` }} />
          </div>
        </div>
      </header>

      <section className="rounded-[12px] bg-white p-4 shadow-sm ring-1 ring-[var(--leash-border)]">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--leash-muted)]">
          Protection
        </h2>
        <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-[var(--leash-muted)]">Budget</dt>
            <dd className="font-semibold text-[var(--leash-navy)]">{money(s.budget || agent.budget)}</dd>
          </div>
          <div>
            <dt className="text-[var(--leash-muted)]">Daily cap</dt>
            <dd className="font-semibold text-[var(--leash-navy)]">{money(s.dailyCap)}</dd>
          </div>
          <div>
            <dt className="text-[var(--leash-muted)]">Period</dt>
            <dd className="font-semibold text-[var(--leash-navy)]">
              {s.periodDays} days · ends {s.endDate}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--leash-muted)]">Flag at</dt>
            <dd className="font-semibold text-[var(--leash-navy)]">{s.flagThresholdPct}% of budget</dd>
          </div>
          <div>
            <dt className="text-[var(--leash-muted)]">Hold above</dt>
            <dd className="font-semibold text-[var(--leash-navy)]">{money(s.requireReviewAbove)}</dd>
          </div>
          <div>
            <dt className="text-[var(--leash-muted)]">Hardness</dt>
            <dd className="font-semibold capitalize text-[var(--leash-navy)]">{s.hardness}</dd>
          </div>
        </dl>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              onSelect();
              onProtect();
            }}
            className={`rounded-[9px] px-3 py-2 text-xs font-bold text-white ${
              agent.protected ? "bg-rose-600" : "bg-[var(--leash-navy)]"
            }`}
          >
            {agent.protected ? "Unprotect…" : "Protect…"}
          </button>
          <button
            type="button"
            onClick={() => {
              onSelect();
              onSettings();
            }}
            className="rounded-[9px] border border-[var(--leash-border)] px-3 py-2 text-xs font-semibold text-[var(--leash-navy)]"
          >
            Edit settings
          </button>
        </div>
      </section>

      {agent.recentFlags.length > 0 && (
        <section className="rounded-[12px] bg-white p-4 shadow-sm ring-1 ring-[var(--leash-border)]">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--leash-muted)]">
            Recent flags
          </h2>
          <ul className="mt-2 space-y-1.5">
            {agent.recentFlags.map((f) => (
              <li key={f.id} className="rounded-[9px] bg-[var(--leash-canvas)] px-2.5 py-1.5 text-xs">
                <span className="font-medium">{f.at}</span>: {f.label}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
