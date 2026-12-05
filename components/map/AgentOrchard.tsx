"use client";

import Link from "next/link";
import { ChannelLogo } from "@/components/brand/ChannelLogos";
import { ServiceLogo } from "@/components/brand/ServiceLogos";
import { useBo } from "@/components/shell/BoContext";
import {
  CHANNEL_LABEL,
  COMPANY,
  DEPTS,
  agentsInDept,
  deptById,
  deptSpend,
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

  const open = agents.filter((a) => !a.protected).length;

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
            {agents.length - open} protected
            {open > 0 && <span className="text-[var(--leash-warn)]"> · {open} open</span>}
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

        <div
          className="absolute left-1/2 top-[14%] z-10 -translate-x-1/2 -translate-y-1/2"
        >
          <div className="min-w-[160px] rounded-[12px] bg-white px-4 py-3 text-center shadow-[0_8px_24px_rgba(20,38,83,0.1)] ring-2 ring-[var(--leash-blue)]">
            <div className="text-sm font-bold text-[var(--leash-navy)]">{COMPANY.name}</div>
            <div className="text-[11px] text-[var(--leash-blue)]">Company · Leash hub</div>
          </div>
        </div>

        {DEPTS.map((d) => {
          const stats = deptSpend(agents, d.id);
          return (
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
          );
        })}
      </div>

      <PurchaseStrip purchases={purchases.slice(0, 6)} agents={agents} />
    </div>
  );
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
  const feed = purchases.filter((p) => agents.some((a) => a.id === p.agentId)).slice(0, 12);

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 p-5">
      <header className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="rounded-[9px] px-2.5 py-1.5 text-sm font-medium text-[var(--leash-blue)] hover:bg-[var(--leash-blue-soft)]"
        >
          ← Company
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold text-[var(--leash-navy)]">{dept.name}</h1>
          <p className="text-sm text-[var(--leash-muted)]">
            {dept.blurb} · {money(stats.spent)} / {money(stats.budget)}
          </p>
        </div>
        <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold ring-1 ring-[var(--leash-border)]">
          {agents.length} agents
        </span>
      </header>

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[1fr_280px]">
        <div className="relative min-h-0 overflow-hidden rounded-[16px] bg-white shadow-sm ring-1 ring-[var(--leash-border)]">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,_#e8edff_0%,_transparent_60%)]" />
          {agents.map((a) => {
            const selected = selection.type === "agent" && selection.id === a.id;
            return (
              <div
                key={a.id}
                className={`agent-drift absolute z-10 -translate-x-1/2 -translate-y-1/2 ${
                  selected ? "z-20" : ""
                }`}
                style={{ left: `${a.x}%`, top: `${a.y}%` }}
              >
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectAgent(a)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") onSelectAgent(a);
                  }}
                  className={`w-[200px] cursor-pointer rounded-[12px] bg-white px-3 py-2.5 shadow-[0_8px_24px_rgba(20,38,83,0.1)] ring-1 ${
                    selected ? "ring-2 ring-[var(--leash-blue)]" : "ring-[var(--leash-border)]"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <ChannelLogo kind={a.channel} size={26} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-[var(--leash-navy)]">{a.name}</div>
                      <div className="flex items-center gap-1 text-[10px] text-[var(--leash-muted)]">
                        <ServiceLogo kind={a.platform} size={12} />
                        {a.platform} · {CHANNEL_LABEL[a.channel]}
                      </div>
                    </div>
                  </div>
                  <div className="mt-1.5 font-mono text-[12px] text-[var(--leash-navy)]">
                    <span className="tick-pulse inline-block">{money(a.spent)}</span>
                    <span className="text-[var(--leash-muted)]"> / {money(a.budget)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onProtect(a);
                    }}
                    className={`mt-2 w-full rounded-[9px] px-2 py-1.5 text-[11px] font-bold ${
                      a.protected
                        ? "bg-[var(--leash-blue)] text-white"
                        : "bg-[var(--leash-canvas)] text-[var(--leash-muted)] ring-1 ring-[var(--leash-border)]"
                    }`}
                  >
                    {a.protected ? "Protected" : "Unprotected"}
                  </button>
                  {a.beId && (
                    <Link
                      href={`/agents/${a.beId}`}
                      onClick={(e) => e.stopPropagation()}
                      className="mt-1.5 inline-flex text-[11px] font-semibold text-[var(--leash-blue)] hover:underline"
                    >
                      Detail →
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <aside className="flex min-h-0 flex-col overflow-hidden rounded-[16px] bg-white shadow-sm ring-1 ring-[var(--leash-border)]">
          <div className="border-b border-[var(--leash-border)] px-3 py-2.5 text-xs font-semibold uppercase tracking-wide text-[var(--leash-muted)]">
            Purchase registry
          </div>
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
            {feed.length === 0 && (
              <p className="text-xs text-[var(--leash-muted)]">Waiting for live spend…</p>
            )}
            {feed.map((p) => {
              const agent = agents.find((a) => a.id === p.agentId);
              return (
                <div key={p.id} className="rounded-[9px] bg-[var(--leash-canvas)] px-2.5 py-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[var(--leash-navy)]">{money(p.amount)}</span>
                    <StatusChip status={p.status} />
                  </div>
                  <div className="mt-0.5 truncate text-[var(--leash-muted)]">{p.merchant}</div>
                  <div className="mt-0.5 text-[10px] text-[var(--leash-muted)]">{agent?.name ?? p.agentId}</div>
                </div>
              );
            })}
          </div>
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
