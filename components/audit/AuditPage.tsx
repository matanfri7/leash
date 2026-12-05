"use client";

import Link from "next/link";
import { useMemo } from "react";
import type { RequestStatus } from "@/lib/types";
import { money, ScorePill, StatusBadge, timeOf } from "@/components/ui";
import { useBo } from "@/components/shell/BoContext";

/** Every decision: real engine requests (from /api/feed via BoContext) and demo fleet activity. */
export default function AuditPage() {
  const { purchases, agents } = useBo();

  const rows = useMemo(
    () =>
      purchases
        .map((p) => {
          const agent = agents.find((a) => a.id === p.agentId);
          const status: RequestStatus = p.live
            ? (p.live.beStatus as RequestStatus)
            : p.status === "approved"
              ? "passed"
              : p.status === "held"
                ? "attention"
                : "blocked";
          return {
            id: p.id,
            at: p.at,
            agentName: agent?.name ?? p.agentId,
            merchant: p.merchant,
            amount: p.amount,
            status,
            live: p.live,
          };
        })
        .sort((a, b) => b.at - a.at),
    [purchases, agents],
  );

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-6 pb-28">
      <header>
        <h1 className="text-3xl font-bold text-[var(--leash-navy)]">History</h1>
        <p className="mt-1 text-sm text-[var(--leash-muted)]">
          Every decision, in order. Updates live as agents spend. Scored rows come from the Leash risk engine; open one
          for the full evidence.
        </p>
        <Link href="/api/audit/verify" className="mt-2 inline-block text-xs font-medium text-[var(--leash-blue)] hover:underline">
          Verify the tamper-evident audit chain →
        </Link>
      </header>
      <div className="overflow-hidden rounded-[12px] bg-white shadow-sm ring-1 ring-[var(--leash-border)]">
        {!rows.length && (
          <p className="p-8 text-center text-sm text-[var(--leash-muted)]">
            No decisions yet. Spend ticks and held exceptions appear here as they land.
          </p>
        )}
        <ul className="divide-y divide-[var(--leash-border)]">
          {rows.map((r) => {
            const body = (
              <>
                <span className="font-mono text-[11px] text-[var(--leash-muted)]">{timeOf(r.at)}</span>
                {r.live && <ScorePill score={r.live.score} color={r.live.color} />}
                <span className="min-w-0 flex-1 truncate text-[var(--leash-navy)]">
                  {r.agentName} → {r.merchant}
                </span>
                <span className="font-mono">{money(r.amount)}</span>
                <StatusBadge status={r.status} />
              </>
            );
            return (
              <li key={r.id}>
                {r.live ? (
                  <Link
                    href={`/requests/${r.id}`}
                    className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-[var(--leash-canvas)]"
                  >
                    {body}
                  </Link>
                ) : (
                  <div className="flex items-center gap-3 px-4 py-3 text-sm">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
