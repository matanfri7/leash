"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { DEPT_COLOR, type FleetNode } from "@/lib/demo/fleet";
import { useBo } from "@/components/shell/BoContext";
import { money } from "@/components/ui";

export default function AgentOrchard() {
  const { fleet, setFleet, selection, select, toggleHarness } = useBo();
  const svgRef = useRef<SVGSVGElement>(null);
  const [dragId, setDragId] = useState<string | null>(null);

  const hub = fleet.find((n) => n.id === "hub");
  const agents = fleet.filter((n) => n.id !== "hub");

  function onPointerDown(id: string, e: React.PointerEvent) {
    if (id === "hub") {
      select({ type: "page", name: "Fleet map" });
      return;
    }
    (e.target as Element).setPointerCapture?.(e.pointerId);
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
          ? { ...n, x: Math.min(92, Math.max(8, x)), y: Math.min(90, Math.max(12, y)) }
          : n,
      ),
    );
  }

  function onPointerUp() {
    setDragId(null);
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-4 p-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-50">Fleet</h1>
          <p className="mt-1 text-sm text-slate-500">Drag agents · toggle harness · click to brief the co-pilot</p>
        </div>
        <div className="flex flex-wrap gap-2 text-[11px]">
          {(Object.keys(DEPT_COLOR) as Array<keyof typeof DEPT_COLOR>).map((d) => (
            <span key={d} className="inline-flex items-center gap-1.5 text-slate-400">
              <span className="h-2 w-2 rounded-full" style={{ background: DEPT_COLOR[d] }} />
              {d}
            </span>
          ))}
        </div>
      </header>

      <div className="relative min-h-[420px] flex-1 overflow-hidden rounded-2xl border border-[var(--leash-border)] bg-[radial-gradient(ellipse_at_center,_#141A22_0%,_#0A0D12_70%)]">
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
                stroke={a.harnessOn ? "rgba(61,220,151,0.35)" : "rgba(100,116,139,0.25)"}
                strokeWidth={a.harnessOn ? 2 : 1.5}
                strokeDasharray={a.harnessOn ? undefined : "4 4"}
              />
            ))}
        </svg>

        {fleet.map((n) => (
          <NodeCard
            key={n.id}
            node={n}
            selected={selection.type === "agent" && selection.id === n.id}
            onPointerDown={(e) => onPointerDown(n.id, e)}
            onToggle={() => toggleHarness(n.id)}
          />
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {agents.slice(0, 3).map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={() => select({ type: "agent", id: a.id, name: a.name })}
            className="rounded-xl border border-[var(--leash-border)] bg-[#121820] px-3 py-2 text-left hover:border-slate-600"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-slate-100">{a.name}</span>
              <span className={`text-[10px] font-bold ${a.harnessOn ? "text-emerald-300" : "text-slate-500"}`}>
                {a.harnessOn ? "HARNESS" : "OPEN"}
              </span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              {a.dept} · {money(a.spent)} / {money(a.budget)}
            </div>
            {a.beId && (
              <Link href={`/agents/${a.beId}`} className="mt-1 inline-block text-[11px] text-sky-400 hover:underline">
                Detail
              </Link>
            )}
          </button>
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
  const isHub = node.id === "hub";
  return (
    <div
      className={`absolute -translate-x-1/2 -translate-y-1/2 select-none ${dragCursor(isHub)}`}
      style={{ left: `${node.x}%`, top: `${node.y}%` }}
      onPointerDown={onPointerDown}
    >
      <div
        className={`min-w-[128px] rounded-xl border px-3 py-2 shadow-lg backdrop-blur ${
          isHub
            ? "border-emerald-700/50 bg-[#0F1612]/95"
            : selected
              ? "border-emerald-500/60 bg-[#121820]/95 ring-2 ring-emerald-500/30"
              : "border-[var(--leash-border)] bg-[#121820]/95"
        }`}
      >
        <div className="flex items-center gap-2">
          {!isHub && (
            <span className="h-2 w-2 rounded-full" style={{ background: DEPT_COLOR[node.dept] }} />
          )}
          <span className="text-sm font-semibold text-slate-50">{node.name}</span>
        </div>
        {!isHub && (
          <>
            <div className="mt-1 text-[10px] uppercase tracking-wider text-slate-500">{node.dept}</div>
            <div className="mt-1 font-mono text-[11px] text-slate-400">
              {money(node.spent)}/{money(node.budget)}
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggle();
              }}
              className={`mt-2 w-full rounded-md px-2 py-1 text-[11px] font-bold ${
                node.harnessOn
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "bg-slate-800 text-slate-400"
              }`}
            >
              {node.harnessOn ? "Harness on" : "Harness off"}
            </button>
          </>
        )}
        {isHub && <div className="mt-1 text-[11px] text-emerald-300/90">Payment harness hub</div>}
      </div>
    </div>
  );
}

function dragCursor(isHub: boolean) {
  return isHub ? "cursor-default" : "cursor-grab active:cursor-grabbing";
}
