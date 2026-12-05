"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ChannelLogo } from "@/components/brand/ChannelLogos";
import { ServiceLogo } from "@/components/brand/ServiceLogos";
import AddAgentModal from "@/components/shell/AddAgentModal";
import { useBo } from "@/components/shell/BoContext";
import {
  CHANNEL_LABEL,
  COMPANY,
  DEPTS,
  MARKETING_LANES,
  PLATFORM_LABEL,
  agentsInDept,
  companySpend,
  deptById,
  deptSpend,
  purchasesForAgent,
  type ChannelKind,
  type FleetAgent,
  type Purchase,
} from "@/lib/demo/fleet";
import { money } from "@/components/ui";

export default function AgentOrchard() {
  const { mapView, setMapView, agents, purchases, select, openProtectModal, selection } = useBo();

  if (mapView.level === "dept") {
    return (
      <DeptView
        deptId={mapView.deptId}
        agents={agentsInDept(agents, mapView.deptId)}
        purchases={purchases}
        selection={selection}
        onBack={() => {
          setMapView({ level: "company" });
          select({ type: "page", name: "Home" });
        }}
        onSelectAgent={(a) => select({ type: "agent", id: a.id, name: a.name })}
        onProtect={(a) => openProtectModal(a.id, a.protected ? "unprotect" : "protect")}
      />
    );
  }

  const company = companySpend(agents);
  // Dept cards must sum to company totals (same deptSpend helper lanes/live scan use)
  const deptCards = DEPTS.map((d) => ({ dept: d, stats: deptSpend(agents, d.id) }));

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 p-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-[var(--leash-muted)]">{COMPANY.name}</p>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--leash-navy)]">Who can spend today?</h1>
          <p className="mt-1 text-sm text-[var(--leash-muted)]">{COMPANY.tagline} · click a department</p>
        </div>
        <div className="flex items-center gap-3 rounded-[12px] bg-white px-4 py-2 shadow-sm ring-1 ring-[var(--leash-border)]">
          <span className="live-dot h-2 w-2 rounded-full bg-[var(--leash-ok)]" />
          <span className="text-sm text-[var(--leash-navy)]">
            {company.protected} protected
            {company.open > 0 && <span className="text-[var(--leash-warn)]"> · {company.open} open</span>}
          </span>
        </div>
      </header>

      <div className="relative min-h-0 flex-1 overflow-hidden rounded-[16px] bg-white shadow-sm ring-1 ring-[var(--leash-border)]">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_#e8edff_0%,_transparent_55%)]" />
        <svg className="absolute inset-0 h-full w-full" aria-hidden>
          {DEPTS.map((d) => (
            <line
              key={d.id}
              x1="50%"
              y1="18%"
              x2={`${d.x}%`}
              y2={`${d.y}%`}
              stroke="rgba(31,69,230,0.28)"
              strokeWidth="2"
            />
          ))}
        </svg>

        <div className="absolute left-1/2 top-[14%] z-10 -translate-x-1/2 -translate-y-1/2">
          <div className="min-w-[180px] rounded-[12px] bg-white px-4 py-3 text-center shadow-[0_8px_24px_rgba(20,38,83,0.1)] ring-2 ring-[var(--leash-blue)]">
            <div className="text-sm font-bold text-[var(--leash-navy)]">{COMPANY.name}</div>
            <div className="text-[11px] text-[var(--leash-blue)]">Company · Leash hub</div>
            <div className="mt-1.5 font-mono text-[12px] text-[var(--leash-navy)]">
              {money(company.spent)}
              <span className="text-[var(--leash-muted)]"> / {money(company.budget)}</span>
            </div>
            <div className="mt-0.5 text-[10px] text-[var(--leash-muted)]">
              {company.protected}/{company.total} protected
            </div>
          </div>
        </div>

        {deptCards.map(({ dept: d, stats }) => (
          <button
            key={d.id}
            type="button"
            className="absolute z-10 -translate-x-1/2 -translate-y-1/2 text-left transition-transform hover:scale-[1.03]"
            style={{ left: `${d.x}%`, top: `${d.y}%` }}
            onClick={() => {
              setMapView({ level: "dept", deptId: d.id });
              select({ type: "dept", id: d.id, name: d.name });
            }}
          >
            <div className="min-w-[168px] rounded-[12px] bg-white px-3 py-2.5 shadow-[0_8px_24px_rgba(20,38,83,0.08)] ring-1 ring-[var(--leash-border)]">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: d.color }} />
                <span className="text-sm font-semibold text-[var(--leash-navy)]">{d.name}</span>
              </div>
              <div className="mt-1 text-[10px] text-[var(--leash-muted)]">{d.blurb}</div>
              <div className="mt-1.5 font-mono text-[12px] text-[var(--leash-navy)]">
                <span className="tick-pulse inline-block">{money(stats.spent)}</span>
                <span className="text-[var(--leash-muted)]"> / {money(stats.budget)}</span>
              </div>
              <div className="mt-1 text-[10px] font-medium text-[var(--leash-blue)]">
                {stats.protected}/{stats.total} protected · Enter →
              </div>
            </div>
          </button>
        ))}
      </div>

      <PurchaseStrip purchases={purchases.slice(0, 6)} agents={agents} />
    </div>
  );
}

function lanesForDept(deptId: import("@/lib/demo/fleet").DeptId, agents: FleetAgent[]) {
  if (deptId === "marketing") {
    const used = new Set(agents.map((a) => a.channel));
    const base = MARKETING_LANES.filter((l) => used.has(l.id));
    const extras = [...used]
      .filter((c) => !MARKETING_LANES.some((l) => l.id === c))
      .map((c) => ({ id: c, label: CHANNEL_LABEL[c] }));
    return [...base, ...extras];
  }
  const channels = [...new Set(agents.map((a) => a.channel))];
  return channels.map((c) => ({ id: c as ChannelKind, label: CHANNEL_LABEL[c] }));
}

function DeptView({
  deptId,
  agents,
  purchases,
  selection,
  onBack,
  onSelectAgent,
  onProtect,
}: {
  deptId: import("@/lib/demo/fleet").DeptId;
  agents: FleetAgent[];
  purchases: Purchase[];
  selection: { type: string; id?: string };
  onBack: () => void;
  onSelectAgent: (a: FleetAgent) => void;
  onProtect: (a: FleetAgent) => void;
}) {
  const dept = deptById(deptId);
  const stats = deptSpend(agents, deptId);
  const [focusId, setFocusId] = useState<string | null>(
    selection.type === "agent" ? selection.id ?? null : null,
  );
  const [addOpen, setAddOpen] = useState(false);
  const lanes = useMemo(() => {
    const all = lanesForDept(deptId, agents);
    return all.filter((lane) => agents.some((a) => a.channel === lane.id));
  }, [deptId, agents]);

  const focusAgent = agents.find((a) => a.id === focusId) ?? null;
  const focusRows = focusAgent ? purchasesForAgent(purchases, focusAgent.id).slice(0, 6) : [];
  const registry = useMemo(() => {
    const ids = new Set(agents.map((a) => a.id));
    return purchases.filter((p) => ids.has(p.agentId)).slice(0, 8);
  }, [agents, purchases]);

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-hidden p-4 pb-24">
      <header className="flex shrink-0 flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="rounded-[9px] px-2.5 py-1.5 text-sm font-medium text-[var(--leash-blue)] hover:bg-[var(--leash-blue-soft)]"
        >
          ← Company
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold tracking-tight text-[var(--leash-navy)]">{dept.name}</h1>
          <p className="text-xs text-[var(--leash-muted)]">
            Game board · each agent lives in a lane · {money(stats.spent)} / {money(stats.budget)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="grid h-9 w-9 place-items-center rounded-full bg-[var(--leash-navy)] text-lg font-bold leading-none text-white shadow-sm hover:bg-[var(--leash-blue)]"
          aria-label={`Add agent to ${dept.name}`}
          title="Add agent"
        >
          +
        </button>
        <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold ring-1 ring-[var(--leash-border)]">
          {agents.length} agents
        </span>
      </header>

      <AddAgentModal deptId={deptId} open={addOpen} onClose={() => setAddOpen(false)} />

      {/* One viewport: horizontal lane buckets + registry, no page scroll */}
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_200px] gap-3 overflow-hidden">
        <div
          className="grid min-h-0 gap-2 overflow-hidden rounded-[16px] bg-white p-2 shadow-sm ring-1 ring-[var(--leash-border)]"
          style={{ gridTemplateColumns: `repeat(${Math.max(lanes.length, 1)}, minmax(0, 1fr))` }}
        >
          {lanes.map((lane) => {
            const laneAgents = agents.filter((a) => a.channel === lane.id);
            return (
              <div
                key={lane.id}
                className="flex min-h-0 flex-col overflow-hidden rounded-[12px] bg-[var(--leash-canvas)]"
              >
                <div className="flex shrink-0 items-center gap-1.5 border-b border-[var(--leash-border)]/60 px-2.5 py-2">
                  <ChannelLogo kind={lane.id} size={16} />
                  <span className="truncate text-[10px] font-bold uppercase tracking-wide text-[var(--leash-navy)]">
                    {lane.label}
                  </span>
                </div>
                <div className="flex min-h-0 flex-1 flex-col justify-start gap-1.5 overflow-hidden p-1.5">
                  {laneAgents.map((a, i) => {
                    const selected = focusId === a.id;
                    const pct = a.budget ? Math.min(100, Math.round((a.spent / a.budget) * 100)) : 0;
                    return (
                      <div
                        key={a.id}
                        className={`agent-drift shrink-0 rounded-[10px] bg-white px-2 py-1.5 shadow-sm ring-1 transition-shadow ${
                          selected ? "ring-2 ring-[var(--leash-blue)]" : "ring-[var(--leash-border)]"
                        }`}
                        style={{ animationDelay: `${i * 0.2}s` }}
                      >
                        <button
                          type="button"
                          className="flex w-full flex-col items-start gap-1 text-left"
                          onClick={() => {
                            setFocusId(a.id);
                            onSelectAgent(a);
                          }}
                        >
                          <div className="flex w-full items-center gap-1.5">
                            <ChannelLogo kind={a.channel} size={20} />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[11px] font-semibold leading-tight text-[var(--leash-navy)]">
                                {a.name}
                              </div>
                              <div className="flex items-center gap-1 text-[9px] text-[var(--leash-muted)]">
                                <ServiceLogo kind={a.platform} size={10} />
                                {PLATFORM_LABEL[a.platform]}
                              </div>
                            </div>
                          </div>
                          <div className="w-full font-mono text-[10px] leading-tight text-[var(--leash-navy)]">
                            <span className="tick-pulse inline-block">{money(Math.round(a.spent))}</span>
                            <span className="text-[var(--leash-muted)]"> / {money(a.budget)}</span>
                          </div>
                          <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--leash-border)]/50">
                            <div
                              className="h-full rounded-full bg-[var(--leash-blue)] transition-[width] duration-500"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </button>
                        <div className="mt-1 flex gap-1">
                          <button
                            type="button"
                            onClick={() => onProtect(a)}
                            className={`flex-1 rounded-[7px] px-1.5 py-1 text-[9px] font-bold ${
                              a.protected
                                ? "bg-[var(--leash-blue)] text-white"
                                : "bg-white text-[var(--leash-muted)] ring-1 ring-[var(--leash-border)]"
                            }`}
                          >
                            {a.protected ? "Protected" : "Unprotected"}
                          </button>
                          <Link
                            href={`/agents/${a.id}`}
                            className="rounded-[7px] bg-[var(--leash-navy)] px-2 py-1 text-[9px] font-semibold text-white"
                          >
                            Detail
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <aside className="flex min-h-0 flex-col overflow-hidden rounded-[16px] bg-white shadow-sm ring-1 ring-[var(--leash-border)]">
          <div className="shrink-0 border-b border-[var(--leash-border)] px-3 py-2">
            <div className="text-[10px] font-bold uppercase tracking-wide text-[var(--leash-muted)]">
              Purchase registry
            </div>
            {focusAgent && (
              <div className="mt-0.5 truncate text-[11px] font-medium text-[var(--leash-navy)]">
                {focusAgent.name}
              </div>
            )}
          </div>
          <ul className="min-h-0 flex-1 space-y-1.5 overflow-hidden p-2">
            {(focusAgent ? focusRows : registry).map((p) => {
              const agent = agents.find((a) => a.id === p.agentId);
              return (
                <li
                  key={p.id}
                  className="rounded-[9px] bg-[var(--leash-canvas)] px-2 py-1.5 text-[11px]"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono font-semibold text-[var(--leash-navy)]">
                      {money(p.amount)}
                    </span>
                    <StatusChip status={p.status} />
                  </div>
                  <div className="truncate text-[var(--leash-muted)]">{p.merchant}</div>
                  {!focusAgent && (
                    <div className="truncate text-[10px] text-[var(--leash-muted)]">{agent?.name}</div>
                  )}
                </li>
              );
            })}
            {(focusAgent ? focusRows : registry).length === 0 && (
              <li className="px-1 py-3 text-[11px] text-[var(--leash-muted)]">No purchases yet.</li>
            )}
          </ul>
        </aside>
      </div>
    </div>
  );
}

function PurchaseStrip({ purchases, agents }: { purchases: Purchase[]; agents: FleetAgent[] }) {
  return (
    <div className="overflow-hidden rounded-[12px] bg-white shadow-sm ring-1 ring-[var(--leash-border)]">
      <div className="flex items-center gap-2 border-b border-[var(--leash-border)] px-3 py-2">
        <span className="live-dot h-1.5 w-1.5 rounded-full bg-[var(--leash-ok)]" />
        <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--leash-muted)]">
          Live purchases
        </span>
      </div>
      <div className="flex gap-2 overflow-x-auto p-2">
        {purchases.map((p) => {
          const agent = agents.find((a) => a.id === p.agentId);
          return (
            <div
              key={p.id}
              className="min-w-[160px] shrink-0 rounded-[9px] bg-[var(--leash-canvas)] px-2.5 py-2 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono font-medium text-[var(--leash-navy)]">{money(p.amount)}</span>
                <StatusChip status={p.status} />
              </div>
              <div className="mt-0.5 truncate text-[var(--leash-muted)]">{p.merchant}</div>
              <div className="truncate text-[10px] text-[var(--leash-muted)]">{agent?.name}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function StatusChip({ status }: { status: Purchase["status"] }) {
  const cls =
    status === "approved"
      ? "text-[var(--leash-ok)]"
      : status === "held"
        ? "text-[var(--leash-warn)]"
        : "text-[var(--leash-danger)]";
  return <span className={`text-[10px] font-bold uppercase ${cls}`}>{status}</span>;
}
