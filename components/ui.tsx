"use client";

import { useState } from "react";
import type { Decision, RequestStatus, Severity, Signal } from "@/lib/types";

export const money = (n: number) =>
  `$${n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

export const timeOf = (d: string | Date) =>
  new Date(d).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });

export function scoreColor(score: number, decision?: Decision) {
  if (decision === "decline" || score >= 70) return "bg-red-500/15 text-red-300 ring-red-500/40";
  if (decision === "review" || score >= 30) return "bg-amber-500/15 text-amber-300 ring-amber-500/40";
  return "bg-emerald-500/15 text-emerald-300 ring-emerald-500/40";
}

export function ScorePill({ score, decision }: { score: number; decision?: Decision }) {
  return (
    <span
      className={`inline-flex min-w-10 justify-center rounded-md px-2 py-0.5 font-mono text-sm font-bold ring-1 ${scoreColor(score, decision)}`}
    >
      {score}
    </span>
  );
}

const STATUS: Record<RequestStatus, { label: string; cls: string }> = {
  approved: { label: "APPROVED", cls: "bg-emerald-500/20 text-emerald-300 ring-emerald-500/40" },
  approved_by_human: { label: "APPROVED · HUMAN", cls: "bg-emerald-500/20 text-emerald-300 ring-emerald-500/40" },
  pending_review: { label: "HELD", cls: "bg-amber-500/20 text-amber-300 ring-amber-500/50" },
  declined: { label: "DECLINED", cls: "bg-red-500/20 text-red-300 ring-red-500/50" },
  denied_by_human: { label: "DENIED · HUMAN", cls: "bg-red-500/20 text-red-300 ring-red-500/50" },
};

export function StatusBadge({ status }: { status: RequestStatus }) {
  const s = STATUS[status];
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
          {s.evidence && (
            <pre
              className={`mt-2 whitespace-pre-wrap break-words rounded p-2 font-mono text-xs ${
                s.layer === "L3"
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

export function TrustBar({ trust }: { trust: number }) {
  const color = trust >= 60 ? "bg-emerald-500" : trust >= 35 ? "bg-amber-500" : "bg-red-500";
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 flex-1 overflow-hidden rounded bg-slate-800">
        <div className={`h-full ${color} transition-all duration-700`} style={{ width: `${trust}%` }} />
      </div>
      <span className="w-8 text-right font-mono text-xs text-slate-300">{trust}</span>
    </div>
  );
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
