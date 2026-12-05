"use client";

import { useEffect, useState } from "react";
import type { Color, RequestStatus, Severity, Signal } from "@/lib/types";

export const money = (n: number) =>
  `$${n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

export const timeOf = (d: string | Date | number) =>
  new Date(d).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });

/**
 * False on SSR + the component's first client render; true after mount.
 * Use for live fleet/spend figures so selective hydration cannot race
 * parent localStorage/feed effects into a text mismatch.
 */
export function useClientReady() {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready;
}

export const COLOR_CLS: Record<Color, string> = {
  green: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  yellow: "bg-amber-100 text-amber-800 ring-amber-200",
  red: "bg-rose-100 text-rose-700 ring-rose-200",
};
export const COLOR_DOT: Record<Color, string> = {
  green: "bg-emerald-500",
  yellow: "bg-amber-500",
  red: "bg-rose-600",
};

/** Pill classes for a risk score; the engine's color wins when given. */
export function scoreColor(score: number, color?: Color) {
  const c: Color = color ?? (score >= 70 ? "red" : score >= 30 ? "yellow" : "green");
  return COLOR_CLS[c];
}

/** Risk score with its color (green / yellow / red). */
export function ScorePill({ score, color }: { score: number; color?: Color }) {
  return (
    <span
      className={`inline-flex min-w-9 items-center justify-center gap-1 rounded-[9px] px-1.5 py-0.5 font-mono text-xs font-bold ring-1 ${scoreColor(score, color)}`}
      title={color}
    >
      {score}
    </span>
  );
}

const STATUS: Record<RequestStatus, { label: string; cls: string }> = {
  passed: { label: "OK", cls: "bg-emerald-100 text-emerald-800 ring-emerald-200" },
  attention: { label: "HELD", cls: "bg-amber-100 text-amber-800 ring-amber-200" },
  cleared: { label: "OK · YOU", cls: "bg-emerald-100 text-emerald-800 ring-emerald-200" },
  flagged: { label: "DENIED", cls: "bg-rose-100 text-rose-700 ring-rose-200" },
  blocked: { label: "BLOCKED", cls: "bg-rose-100 text-rose-700 ring-rose-200" },
};

export function StatusBadge({ status }: { status: RequestStatus }) {
  const s = STATUS[status] ?? { label: status, cls: "bg-slate-100 text-slate-700 ring-slate-200" };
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
            {s.severity === "critical" && (
              <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">CRITICAL</span>
            )}
            <span className="ml-auto font-mono text-[var(--leash-muted)]">{s.points > 0 ? `+${s.points}` : "·"}</span>
          </div>
          <p className="mt-1 text-sm text-[var(--leash-navy)]">{s.message}</p>
          {s.links && s.links.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-2 text-xs">
              {s.links.map((l, k) => (
                <a
                  key={k}
                  href={l.href}
                  target={l.href.startsWith("/") ? undefined : "_blank"}
                  rel="noreferrer"
                  className="text-[var(--leash-blue)] underline"
                >
                  {l.label}
                </a>
              ))}
            </div>
          )}
          {s.evidence && (
            <pre
              className={`mt-2 whitespace-pre-wrap break-words rounded-[9px] p-2 font-mono text-xs ring-1 ${
                s.layer === "L3" || s.layer === "MEM"
                  ? "bg-rose-50 text-rose-800 ring-rose-100"
                  : "bg-[var(--leash-canvas)] text-[var(--leash-navy)] ring-[var(--leash-border)]"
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
  const color =
    reputation >= 60 ? "bg-[var(--leash-ok)]" : reputation >= 35 ? "bg-[var(--leash-warn)]" : "bg-[var(--leash-danger)]";
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--leash-canvas)]">
        <div className={`h-full ${color} transition-all duration-700`} style={{ width: `${reputation}%` }} />
      </div>
      <span className="w-8 text-right font-mono text-xs text-[var(--leash-muted)]">{reputation}</span>
    </div>
  );
}

/** Same bar, older name used by the fleet UI. */
export function TrustBar({ trust }: { trust: number }) {
  return <ReputationBar reputation={trust} />;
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
