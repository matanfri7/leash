"use client";

import { useEffect, useState } from "react";
import type { AuditEvent, VerifyResult } from "@/lib/governance/audit-log";
import { timeOf } from "./ui";

/** Tamper-evident audit log: latest events and a "Verify log" button that recomputes the chain. */
export function AuditLogPanel({ tick }: { tick: number }) {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [verify, setVerify] = useState<VerifyResult | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stop = false;
    fetch("/api/audit", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => !stop && !j.error && setEvents(j.events))
      .catch(() => {});
    return () => {
      stop = true;
    };
  }, [tick]);

  async function run() {
    setBusy(true);
    try {
      const r = await fetch("/api/audit/verify", { method: "POST" });
      setVerify(await r.json());
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
      <div className="mb-2 flex items-center gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Audit log <span className="normal-case tracking-normal text-slate-600">· hash = sha256(prevHash + event)</span>
        </h2>
        <button onClick={run} disabled={busy} className="ml-auto rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-50">
          {busy ? "Verifying…" : "Verify log"}
        </button>
      </div>
      {verify && (
        <div
          className={`mb-3 rounded-lg px-3 py-2 text-xs ${verify.ok ? "bg-emerald-950/50 text-emerald-200 ring-1 ring-emerald-700/60" : "bg-red-950/60 text-red-200 ring-1 ring-red-700"}`}
        >
          {verify.ok ? (
            <>
              ✅ Chain intact: {verify.events} events verified. Head <span className="font-mono">{verify.head?.slice(0, 16)}…</span>
            </>
          ) : (
            <>
              ⛔ TAMPERING DETECTED at event #{verify.brokenAt}: {verify.problem}
            </>
          )}
        </div>
      )}
      <div className="max-h-[480px] space-y-1 overflow-auto">
        {events.map((e) => (
          <div key={e._id} className="grid grid-cols-[40px_70px_minmax(0,1fr)_90px] items-baseline gap-2 font-mono text-[11px]">
            <span className="text-slate-500">#{e._id}</span>
            <span className="text-slate-500">{timeOf(e.at)}</span>
            <span className="truncate text-slate-200" title={JSON.stringify(e.data)}>
              {e.type} <span className="text-slate-500">· {e.actor}</span>{" "}
              <span className="text-slate-400">{summary(e)}</span>
            </span>
            <span className="truncate text-slate-600" title={e.hash}>
              {e.hash.slice(0, 10)}…
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

function summary(e: AuditEvent): string {
  const d = e.data as Record<string, unknown>;
  if (e.type === "payment.evaluated") return `${d.color} ${d.score} $${d.amount} ${d.merchant}`;
  if (e.type === "alert.raised") return String(d.message ?? "").slice(0, 80);
  if (e.type === "request.reviewed") return `${d.action} ${d.requestId}`;
  if (e.type === "payment.charged") return `$${d.amount} ${d.requestId}`;
  return "";
}
