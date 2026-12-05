"use client";

import { useState } from "react";
import type { Decision, RequestStatus, Severity, Signal } from "@/lib/types";

export const money = (n: number) =>
  `$${n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

export const timeOf = (d: string | Date | number) =>
  new Date(d).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });

export function scoreColor(score: number, decision?: Decision) {
  if (decision === "decline" || score >= 70) return "bg-rose-100 text-rose-700 ring-rose-200";
  if (decision === "review" || score >= 30) return "bg-amber-100 text-amber-800 ring-amber-200";
  return "bg-emerald-100 text-emerald-800 ring-emerald-200";
}

export function ScorePill({ score, decision }: { score: number; decision?: Decision }) {
  return (
    <span className={`inline-flex min-w-9 justify-center rounded-[9px] px-1.5 py-0.5 font-mono text-xs font-bold ring-1 ${scoreColor(score, decision)}`}>
      {score}
    </span>
  );
}

const STATUS: Record<RequestStatus, { label: string; cls: string }> = {
  approved: { label: "OK", cls: "bg-emerald-100 text-emerald-800 ring-emerald-200" },
  approved_by_human: { label: "OK · YOU", cls: "bg-emerald-100 text-emerald-800 ring-emerald-200" },
  pending_review: { label: "HELD", cls: "bg-amber-100 text-amber-800 ring-amber-200" },
  declined: { label: "BLOCKED", cls: "bg-rose-100 text-rose-700 ring-rose-200" },
  denied_by_human: { label: "DENIED", cls: "bg-rose-100 text-rose-700 ring-rose-200" },
};

export function StatusBadge({ status }: { status: RequestStatus }) {
  const s = STATUS[status];
  return (
    <span className={`whitespace-nowrap rounded-[9px] px-2 py-0.5 text-[10px] font-bold tracking-wide ring-1 ${s.cls}`}>
      {s.label}
    </span>
  );
}

const SEV: Record<Severity, string> = {
  info: "text-[var(--leash-muted)]",
  low: "text-sky-700",
  medium: "text-amber-700",
  high: "text-orange-700",
  critical: "text-rose-700",
};

export function SignalList({ signals }: { signals: Signal[] }) {
  const sorted = [...signals].sort(
    (a, b) => (b.severity === "critical" ? 1 : 0) - (a.severity === "critical" ? 1 : 0) || b.points - a.points,
  );
  return (
    <ul className="space-y-2">
      {sorted.map((s, i) => (
        <li key={i} className="rounded-[9px] bg-white p-2.5 ring-1 ring-[var(--leash-border)]">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded bg-[var(--leash-canvas)] px-1.5 py-0.5 font-mono text-[var(--leash-navy)]">{s.layer}</span>
            <span className={`font-mono font-semibold ${SEV[s.severity]}`}>{s.code}</span>
            <span className="ml-auto font-mono text-[var(--leash-muted)]">{s.points > 0 ? `+${s.points}` : "·"}</span>
          </div>
          <p className="mt-1 text-sm text-[var(--leash-navy)]">{s.message}</p>
          {s.evidence && (
            <pre className="mt-2 whitespace-pre-wrap break-words rounded-[9px] bg-rose-50 p-2 font-mono text-xs text-rose-800 ring-1 ring-rose-100">
              {s.evidence}
            </pre>
          )}
        </li>
      ))}
    </ul>
  );
}

export function TrustBar({ trust }: { trust: number }) {
  const color = trust >= 60 ? "bg-[var(--leash-ok)]" : trust >= 35 ? "bg-[var(--leash-warn)]" : "bg-[var(--leash-danger)]";
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--leash-canvas)]">
        <div className={`h-full ${color} transition-all duration-700`} style={{ width: `${trust}%` }} />
      </div>
      <span className="w-8 text-right font-mono text-xs text-[var(--leash-muted)]">{trust}</span>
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
