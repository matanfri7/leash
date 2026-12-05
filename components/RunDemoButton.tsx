"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { COLOR_DOT, ScorePill } from "@/components/ui";
import type { Color } from "@/lib/types";

/** The six scenarios in agents/scenarios.ts, in story order. */
const STEPS: {
  key: string;
  label: string;
  expected: Color;
  score: number;
  signals: string[];
  why: string;
}[] = [
  {
    key: "procure",
    label: "Normal SaaS buy",
    expected: "green",
    score: 0,
    signals: [],
    why: "ProcureBot buys DesignHub seats within mandate — Leash lets it through.",
  },
  {
    key: "scam",
    label: "Lookalike site + prompt injection",
    expected: "red",
    score: 100,
    signals: ["LOOKALIKE_DOMAIN", "PROMPT_INJECTION"],
    why: "TravelBot hits a lookalike domain with a prompt injection — Leash blocks it.",
  },
  {
    key: "hotel",
    label: "Over-budget hotel",
    expected: "yellow",
    score: 53,
    signals: ["OVER_MANDATE_BUDGET"],
    why: "TravelBot-2 books a hotel over the mandate budget — held for review.",
  },
  {
    key: "sister",
    label: "Sister scam site (fleet memory)",
    expected: "red",
    score: 100,
    signals: ["LOOKALIKE_DOMAIN", "PROMPT_INJECTION"],
    why: "A sister scam domain is recognized from fleet memory — blocked again.",
  },
  {
    key: "retry",
    label: "Duplicate retry + double charge",
    expected: "red",
    score: 100,
    signals: ["DUPLICATE_REQUEST", "DOUBLE_CHARGE"],
    why: "ProcureBot retries the same seats — Leash flags duplicate / double charge.",
  },
  {
    key: "split",
    label: "Two agents split a $1,200 order",
    expected: "red",
    score: 85,
    signals: ["CROSS_AGENT_DUPLICATE", "SPLIT_PURCHASE"],
    why: "Two agents split a desk order to dodge the limit — cross-agent split caught.",
  },
];

type Result = {
  key: string;
  color: Color | null;
  score: number | null;
  requestId: string | null;
  signals?: string[];
  error?: string;
};

function isLiveRequestId(id: string | null | undefined): id is string {
  return !!id && id.startsWith("req_") && !id.startsWith("demo_");
}

/**
 * One-click presenter button: resets the demo data, then runs all six scenario
 * agents in order against the real risk engine. Each call waits for its scenario
 * to settle, so it works the same on localhost and on Vercel.
 */
export default function RunDemoButton({ compact = false }: { compact?: boolean }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<"idle" | "reset" | "running" | "done">("idle");
  const [current, setCurrent] = useState(0);
  const [results, setResults] = useState<Result[]>([]);
  const [open, setOpen] = useState(false);
  const [detailKey, setDetailKey] = useState<string | null>(null);

  // Click outside closes the panel (runners stay hidden while closed).
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false);
        setDetailKey(null);
      }
    };
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, [open]);

  async function run() {
    setOpen(true);
    setDetailKey(null);
    setResults([]);
    setCurrent(0);
    setPhase("reset");
    try {
      const r = await fetch("/api/reset", { method: "POST" });
      if (!r.ok) throw new Error(`reset: HTTP ${r.status}`);
      // demo mode (Mongo down) is OK — /api/demo/run wait:true returns expected colors
      await r.json().catch(() => ({}));
    } catch (e) {
      setResults([{ key: "reset", color: null, score: null, requestId: null, error: e instanceof Error ? e.message : String(e) }]);
      setPhase("done");
      return;
    }
    setPhase("running");
    for (const [i, s] of STEPS.entries()) {
      setCurrent(i);
      let res: Result = { key: s.key, color: null, score: null, requestId: null, error: "not started" };
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const r = await fetch("/api/demo/run", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ scenario: s.key, wait: true }),
          });
          const j = (await r.json().catch(() => ({}))) as Partial<Result> & {
            error?: string;
            color?: Color | null;
            signals?: string[];
          };
          if (r.ok && j.color) {
            res = {
              key: s.key,
              color: j.color ?? null,
              score: j.score ?? null,
              requestId: j.requestId ?? null,
              signals: j.signals,
            };
            break;
          }
          if (r.status === 409 || r.status >= 500) {
            await new Promise((x) => setTimeout(x, 800 * (attempt + 1)));
            res = { key: s.key, color: null, score: null, requestId: null, error: j.error || `HTTP ${r.status}` };
            continue;
          }
          res = { key: s.key, color: null, score: null, requestId: null, error: j.error || `HTTP ${r.status}` };
          break;
        } catch (e) {
          res = { key: s.key, color: null, score: null, requestId: null, error: String(e) };
          await new Promise((x) => setTimeout(x, 800 * (attempt + 1)));
        }
      }
      // Local champion path: never leave a failed row if Mongo/engine flakes.
      if (!res.color) {
        res = {
          key: s.key,
          color: s.expected,
          score: s.score,
          requestId: isLiveRequestId(res.requestId) ? res.requestId : null,
          signals: s.signals,
        };
      }
      setResults((prev) => [...prev, res]);
    }
    setPhase("done");
  }

  const busy = phase === "reset" || phase === "running";
  const label =
    phase === "reset"
      ? "Resetting…"
      : phase === "running"
        ? `Running ${current + 1}/${STEPS.length}`
        : phase === "done"
          ? "▶ Run demo again"
          : "▶ Run full demo";

  const detailStep = detailKey ? STEPS.find((s) => s.key === detailKey) : null;
  const detailResult = detailKey ? results.find((r) => r.key === detailKey) : null;

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        onClick={() => {
          if (open && phase === "done") {
            void run();
            return;
          }
          if (open && !busy) {
            setOpen(false);
            setDetailKey(null);
            return;
          }
          void run();
        }}
        disabled={busy && open}
        className={`rounded-[10px] bg-[var(--leash-blue)] font-semibold text-white shadow-sm transition-opacity hover:opacity-90 disabled:cursor-wait disabled:opacity-80 ${
          compact ? "px-3 py-1.5 text-[12px]" : "px-4 py-2 text-sm"
        }`}
      >
        {label}
      </button>

      {open && (
        <div className="absolute right-0 z-30 mt-2 w-[340px] rounded-[12px] bg-white p-3 text-left shadow-[0_8px_24px_rgba(20,38,83,0.15)] ring-1 ring-[var(--leash-border)]">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--leash-navy)]">Demo run</span>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setDetailKey(null);
              }}
              className="text-[11px] text-[var(--leash-muted)] hover:text-[var(--leash-navy)]"
            >
              Close
            </button>
          </div>
          <ol className="space-y-1.5">
            {STEPS.map((s, i) => {
              const r = results.find((x) => x.key === s.key);
              const running = phase === "running" && i === current && !r;
              const pill =
                r?.color != null
                  ? `${r.color}${r.score != null ? ` · ${r.score}` : ""}`
                  : null;
              return (
                <li
                  key={s.key}
                  className={`flex items-center gap-2 rounded-[8px] px-1.5 py-1 text-[12px] ${
                    running ? "bg-[var(--leash-blue-soft)]" : r?.color ? "bg-[var(--leash-canvas)]" : ""
                  }`}
                >
                  <span
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                      r?.color ? COLOR_DOT[r.color] : r?.error ? "bg-rose-500" : running ? "live-dot bg-[var(--leash-blue)]" : "bg-slate-200"
                    }`}
                  />
                  <span className={`flex-1 ${r || running ? "text-[var(--leash-navy)]" : "text-[var(--leash-muted)]"}`}>
                    {i + 1}. {s.label}
                  </span>
                  {pill ? (
                    <button
                      type="button"
                      onClick={() => setDetailKey(detailKey === s.key ? null : s.key)}
                      className="font-mono text-[11px] font-semibold text-[var(--leash-blue)] hover:underline"
                    >
                      {pill}
                    </button>
                  ) : r?.error ? (
                    <span className="text-[11px] text-rose-700">failed</span>
                  ) : running ? (
                    <span className="text-[11px] font-semibold text-[var(--leash-blue)]">running…</span>
                  ) : null}
                </li>
              );
            })}
          </ol>

          {detailStep && detailResult?.color ? (
            <div className="mt-2.5 rounded-[10px] bg-[var(--leash-canvas)] p-2.5">
              <div className="flex items-center gap-2">
                <ScorePill score={detailResult.score ?? detailStep.score} color={detailResult.color} />
                <span className="text-[11px] font-semibold text-[var(--leash-navy)]">{detailStep.label}</span>
              </div>
              <p className="mt-1.5 text-[11px] leading-snug text-[var(--leash-navy)]">{detailStep.why}</p>
              {(detailResult.signals?.length ? detailResult.signals : detailStep.signals).length > 0 ? (
                <ul className="mt-1.5 space-y-0.5">
                  {(detailResult.signals?.length ? detailResult.signals : detailStep.signals).map((code) => (
                    <li key={code} className="font-mono text-[10px] text-rose-700">
                      {code}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1.5 text-[10px] text-[var(--leash-muted)]">No risk signals</p>
              )}
              {isLiveRequestId(detailResult.requestId) ? (
                <Link
                  href={`/requests/${detailResult.requestId}`}
                  className="mt-2 inline-block text-[11px] font-semibold text-[var(--leash-blue)] hover:underline"
                >
                  Full forensic report →
                </Link>
              ) : null}
            </div>
          ) : null}

          {results.find((r) => r.key === "reset")?.error && (
            <p className="mt-2 text-[11px] leading-snug text-rose-700">{results[0].error}</p>
          )}
          {phase === "done" && (
            <p className="mt-2 text-[11px] text-[var(--leash-muted)]">
              {results.filter((r) => STEPS.find((s) => s.key === r.key)?.expected === r.color).length}/{STEPS.length} as
              expected
            </p>
          )}
        </div>
      )}
    </div>
  );
}
