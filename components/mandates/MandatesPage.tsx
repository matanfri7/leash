"use client";

import { useBo } from "@/components/shell/BoContext";
import { money } from "@/components/ui";

export default function MandatesPage() {
  const { fleet, select, toggleProtected } = useBo();
  const agents = fleet.filter((n) => n.kind !== "hub");

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-6">
      <header>
        <h1 className="text-3xl font-bold text-[var(--leash-navy)]">Budgets</h1>
        <p className="mt-1 text-sm text-[var(--leash-muted)]">Department wallets agents spend from.</p>
      </header>
      <div className="space-y-3">
        {agents.map((a) => {
          const pct = Math.min(100, (a.spent / Math.max(1, a.budget)) * 100);
          return (
            <div
              key={a.id}
              role="button"
              tabIndex={0}
              onClick={() => select({ type: "agent", id: a.id, name: a.name })}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  select({ type: "agent", id: a.id, name: a.name });
                }
              }}
              className="w-full cursor-pointer rounded-[12px] bg-white p-4 text-left shadow-sm ring-1 ring-[var(--leash-border)] hover:ring-[var(--leash-blue)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-[var(--leash-navy)]">{a.name}</div>
                  <div className="text-xs text-[var(--leash-muted)]">{a.dept}</div>
                </div>
                <button
                  type="button"
                  className={`rounded-[9px] px-2.5 py-1 text-[11px] font-bold ${
                    a.protected ? "bg-[var(--leash-blue)] text-white" : "bg-[var(--leash-canvas)] text-[var(--leash-muted)]"
                  }`}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleProtected(a.id);
                  }}
                >
                  {a.protected ? "Protected" : "Unprotected"}
                </button>
              </div>
              <div className="mt-3 flex justify-between font-mono text-sm text-[var(--leash-navy)]">
                <span>{money(a.spent)}</span>
                <span className="text-[var(--leash-muted)]">{money(a.budget)}</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--leash-canvas)]">
                <div className="h-full rounded-full bg-[var(--leash-blue)] transition-all" style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
