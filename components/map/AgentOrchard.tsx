"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { DEPT_COLOR, type FleetNode } from "@/lib/demo/fleet";
import { useBo } from "@/components/shell/BoContext";
import { money } from "@/components/ui";

export default function AgentOrchard() {
  const { fleet, setFleet, selection, select, toggleProtected } = useBo();
  const svgRef = useRef<SVGSVGElement>(null);
  const [dragId, setDragId] = useState<string | null>(null);

  const hub = fleet.find((n) => n.id === "hub");
  const agents = fleet.filter((n) => n.kind !== "hub");
  const unprotected = agents.filter((a) => !a.protected).length;

  function onPointerDown(id: string, e: React.PointerEvent) {
    if (id === "hub") {
      select({ type: "page", name: "Home" });
      return;
    }
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDragId(id);
    const node = fleet.find((n) => n.id === id);
    if (node) select({ type: "agent", id, name: node.name });
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!dragId || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setFleet((prev) =>
      prev.map((n) =>
        n.id === dragId
          ? { ...n, x: Math.min(90, Math.max(10, x)), y: Math.min(88, Math.max(14, y)) }
          : n,
      ),
    );
  }

  function onPointerUp() {
    setDragId(null);
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-5 p-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-[var(--leash-muted)]">Good afternoon</p>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--leash-navy)]">Who can spend today?</h1>
          <p className="mt-1 text-sm text-[var(--leash-muted)]">
            Drag cards · turn protection on · watch spend tick live
          </p>
        </div>
        <div className="flex items-center gap-3 rounded-[12px] bg-white px-4 py-2 shadow-sm ring-1 ring-[var(--leash-border)]">
          <span className="live-dot h-2 w-2 rounded-full bg-[var(--leash-ok)]" />
          <span className="text-sm text-[var(--leash-navy)]">
            {agents.length - unprotected} protected
            {unprotected > 0 && (
              <span className="text-[var(--leash-warn)]"> · {unprotected} open</span>
            )}
          </span>
        </div>
      </header>

      <div className="relative min-h-[460px] flex-1 overflow-hidden rounded-[16px] bg-white shadow-sm ring-1 ring-[var(--leash-border)]">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_#e8edff_0%,_transparent_55%)]" />
        <svg
          ref={svgRef}
          className="absolute inset-0 h-full w-full touch-none"
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={onPointerUp}
        >
          {hub &&
            agents.map((a) => (
              <line
                key={`e-${a.id}`}
                x1={`${hub.x}%`}
                y1={`${hub.y}%`}
                x2={`${a.x}%`}
                y2={`${a.y}%`}
                stroke={a.protected ? "rgba(31,69,230,0.35)" : "rgba(107,115,133,0.35)"}
                strokeWidth={a.protected ? 2.5 : 1.5}
                strokeDasharray={a.protected ? undefined : "5 5"}
              />
            ))}
        </svg>

        {fleet.map((n) => (
          <NodeCard
            key={n.id}
            node={n}
            selected={selection.type === "agent" && selection.id === n.id}
            onPointerDown={(e) => onPointerDown(n.id, e)}
            onToggle={() => toggleProtected(n.id)}
          />
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {agents.slice(0, 3).map((a) => (
          <div
            key={a.id}
            className="rounded-[12px] bg-white p-3 shadow-sm ring-1 ring-[var(--leash-border)]"
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                className="text-left text-sm font-semibold text-[var(--leash-navy)] hover:underline"
                onClick={() => select({ type: "agent", id: a.id, name: a.name })}
              >
                {a.name}
              </button>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  a.protected ? "bg-[var(--leash-blue-soft)] text-[var(--leash-blue)]" : "bg-[#f3f4f6] text-[var(--leash-muted)]"
                }`}
              >
                {a.protected ? "PROTECTED" : "OPEN"}
              </span>
            </div>
            <div className="mt-1 text-xs text-[var(--leash-muted)]">
              {a.dept} · <span className="font-mono text-[var(--leash-navy)]">{money(a.spent)}</span> / {money(a.budget)}
            </div>
            {a.beId && (
              <Link
                href={`/agents/${a.beId}`}
                className="mt-2 inline-flex rounded-[9px] bg-[var(--leash-navy)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--leash-blue)]"
              >
                Detail
              </Link>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function NodeCard({
  node,
  selected,
  onPointerDown,
  onToggle,
}: {
  node: FleetNode;
  selected: boolean;
  onPointerDown: (e: React.PointerEvent) => void;
  onToggle: () => void;
}) {
  const isHub = node.kind === "hub";
  return (
    <div
      className={`absolute z-10 -translate-x-1/2 -translate-y-1/2 select-none ${isHub ? "cursor-default" : "cursor-grab active:cursor-grabbing"}`}
      style={{ left: `${node.x}%`, top: `${node.y}%` }}
      onPointerDown={onPointerDown}
    >
      <div
        className={`min-w-[150px] rounded-[12px] bg-white px-3 py-2.5 shadow-[0_8px_24px_rgba(20,38,83,0.08)] ring-1 ${
          isHub
            ? "ring-[var(--leash-blue)]"
            : selected
              ? "ring-2 ring-[var(--leash-blue)]"
              : "ring-[var(--leash-border)]"
        }`}
      >
        <div className="flex items-center gap-2">
          {!isHub && <span className="h-2.5 w-2.5 rounded-full" style={{ background: DEPT_COLOR[node.dept] }} />}
          <span className="text-sm font-semibold text-[var(--leash-navy)]">{node.name}</span>
        </div>
        {isHub ? (
          <div className="mt-1 text-[11px] text-[var(--leash-blue)]">Payment control hub</div>
        ) : (
          <>
            <div className="mt-1 text-[10px] font-medium uppercase tracking-wide text-[var(--leash-muted)]">
              {node.dept}
            </div>
            <div className="mt-1 font-mono text-[12px] text-[var(--leash-navy)]">
              <span className="tick-pulse inline-block">{money(node.spent)}</span>
              <span className="text-[var(--leash-muted)]"> / {money(node.budget)}</span>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggle();
              }}
              onPointerDown={(e) => e.stopPropagation()}
              className={`mt-2 w-full rounded-[9px] px-2 py-1.5 text-[11px] font-bold ${
                node.protected
                  ? "bg-[var(--leash-blue)] text-white"
                  : "bg-[var(--leash-canvas)] text-[var(--leash-muted)] ring-1 ring-[var(--leash-border)]"
              }`}
            >
              {node.protected ? "Protected" : "Unprotected"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
