"use client";

import { useMemo } from "react";
import FleetAgentCard from "@/components/fleet/FleetAgentCard";
import { useBo } from "@/components/shell/BoContext";
import { DEPTS, agentsInDept, deptSpend } from "@/lib/demo/fleet";
import { money } from "@/components/ui";

/** Fleet list using the same Marketing-style cards as Home / Live activity. */
export default function AgentsFleet() {
  const { agents, openProtectModal, select, setMapView } = useBo();

  const byDept = useMemo(
    () =>
      DEPTS.map((d) => ({
        dept: d,
        stats: deptSpend(agents, d.id),
        agents: agentsInDept(agents, d.id),
      })).filter((g) => g.agents.length),
    [agents],
  );

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-6 pb-28">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--leash-navy)]">Agents</h1>
        <p className="mt-1 text-sm text-[var(--leash-muted)]">
          Same cards as Marketing lanes. Prefer Home to open a department board.
        </p>
      </header>
      {byDept.map(({ dept, stats, agents: list }) => (
        <section key={dept.id} className="space-y-2">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: dept.color }} />
              <h2 className="text-sm font-semibold text-[var(--leash-navy)]">{dept.name}</h2>
              <span className="text-xs text-[var(--leash-muted)]">
                {stats.protected}/{stats.total} protected
              </span>
            </div>
            <div className="font-mono text-xs text-[var(--leash-navy)]">
              {money(stats.spent)}
              <span className="text-[var(--leash-muted)]"> / {money(stats.budget)}</span>
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((a) => (
              <FleetAgentCard
                key={a.id}
                agent={a}
                size="list"
                onSelect={() => {
                  select({ type: "agent", id: a.id, name: a.name });
                  setMapView({ level: "dept", deptId: a.deptId });
                }}
                onProtect={() => openProtectModal(a.id, a.protected ? "settings" : "protect")}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
