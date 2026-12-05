"use client";

import { useState } from "react";
import type { Color, RequestStatus, Severity, Signal } from "@/lib/types";

export const money = (n: number) =>
  `$${n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

export const timeOf = (d: string | Date) =>
  new Date(d).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });

export const COLOR_CLS: Record<Color, string> = {
  green: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/40",
  yellow: "bg-amber-500/15 text-amber-300 ring-amber-500/40",
  red: "bg-red-500/15 text-red-300 ring-red-500/40",
};
export const COLOR_DOT: Record<Color, string> = {
  green: "bg-emerald-400",
  yellow: "bg-amber-400",
  red: "bg-red-500",
};

/** Score with its color (green / yellow / red). */
export function ScorePill({ score, color }: { score: number; color: Color }) {
  return (
    <span
      className={`inline-flex min-w-12 items-center justify-center gap-1.5 rounded-md px-2 py-0.5 font-mono text-sm font-bold ring-1 ${COLOR_CLS[color]}`}
      title={color}
    >
      <span className={`h-2 w-2 rounded-full ${COLOR_DOT[color]}`} />
      {score}
    </span>
  );
}

const STATUS: Record<RequestStatus, { label: string; cls: string }> = {
  passed: { label: "PASSED", cls: "bg-emerald-500/20 text-emerald-300 ring-emerald-500/40" },
  attention: { label: "NEEDS ATTENTION", cls: "bg-amber-500/20 text-amber-300 ring-amber-500/50" },
  cleared: { label: "CLEARED · HUMAN", cls: "bg-sky-500/20 text-sky-300 ring-sky-500/40" },
  flagged: { label: "FLAGGED · HUMAN", cls: "bg-red-500/20 text-red-300 ring-red-500/50" },
  blocked: { label: "BLOCKED", cls: "bg-red-600 text-white ring-red-500" },
};

export function StatusBadge({ status }: { status: RequestStatus }) {
  const s = STATUS[status] ?? { label: status, cls: "bg-slate-800 text-slate-300 ring-slate-700" };
  return (
    <span className={`whitespace-nowrap rounded px-2 py-0.5 text-[11px] font-bold tracking-wide ring-1 ${s.cls}`}>
      {s.label}
    </span>
  );
}

const SEV: Record<Severity, string> = {
  info: "text-slate-400",
  low: "text-sky-300",
  medium: "text-amber-300",
  high: "text-orange-300",
  critical: "text-red-300",
};

export function SignalList({ signals }: { signals: Signal[] }) {
  const sorted = [...signals].sort(
    (a, b) => (b.severity === "critical" ? 1 : 0) - (a.severity === "critical" ? 1 : 0) || b.points - a.points,
  );
  return (
    <ul className="space-y-2">
      {sorted.map((s, i) => (
        <li key={i} className="rounded-md bg-slate-900/70 p-2.5 ring-1 ring-slate-800">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-slate-300">{s.layer}</span>
            <span className={`font-mono font-semibold ${SEV[s.severity]}`}>{s.code}</span>
            {s.severity === "critical" && (
              <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">CRITICAL</span>
            )}
            <span className="ml-auto font-mono text-slate-400">{s.points > 0 ? `+${s.points}` : "·"}</span>
          </div>
          <p className="mt-1 text-sm text-slate-200">{s.message}</p>
          {s.links && s.links.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-2 text-xs">
              {s.links.map((l, k) => (
                <a key={k} href={l.href} target={l.href.startsWith("/") ? undefined : "_blank"} rel="noreferrer" className="text-sky-300 underline hover:text-sky-200">
                  {l.label}
                </a>
              ))}
            </div>
          )}
          {s.evidence && (
            <pre
              className={`mt-2 whitespace-pre-wrap break-words rounded p-2 font-mono text-xs ${
                s.layer === "L3" || s.layer === "MEM"
                  ? "bg-red-950/70 text-red-200 ring-1 ring-red-700/70"
                  : "bg-slate-950 text-slate-300 ring-1 ring-slate-800"
              }`}
            >
              {s.evidence}
            </pre>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Agent Reputation 0–100 (starts at 50); sets the yellow threshold. */
export function ReputationBar({ reputation }: { reputation: number }) {
  const color = reputation >= 60 ? "bg-emerald-500" : reputation >= 35 ? "bg-amber-500" : "bg-red-500";
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 flex-1 overflow-hidden rounded bg-slate-800">
        <div className={`h-full ${color} transition-all duration-700`} style={{ width: `${reputation}%` }} />
      </div>
      <span className="w-8 text-right font-mono text-xs text-slate-300">{reputation}</span>
    </div>
  );
}

/** Mirror of lib/risk/risk-config yellowThreshold (client-side display only). */
export function yellowAt(reputation: number) {
  return Math.max(20, Math.min(40, 30 + (reputation - 50) / 5));
}

export function useAction() {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function run(key: string, url: string, body?: unknown) {
    setBusy(key);
    setError(null);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body ?? {}),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error || `HTTP ${res.status}`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }
  return { busy, error, run, clearError: () => setError(null) };
}
