"use client";

import { useState } from "react";
import type { MerchantReputation } from "@/lib/reputation";

const TONE: Record<string, string> = {
  bad: "bg-red-500/20 text-red-300 ring-red-500/40",
  neutral: "bg-amber-500/20 text-amber-300 ring-amber-500/40",
  good: "bg-emerald-500/20 text-emerald-300 ring-emerald-500/40",
  unknown: "bg-slate-800 text-slate-300 ring-slate-700",
};

/** Live merchant reputation lookup (You.com search → Gemini verdict), cached 24h in MongoDB. */
export function CheckMerchant() {
  const [domain, setDomain] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<MerchantReputation | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function check(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setRes(null);
    try {
      const r = await fetch("/api/reputation", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ domain }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      setRes(j);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <h2 className="mb-3 flex items-center gap-2 px-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
        Check merchant
        <span className="rounded bg-sky-500/15 px-1.5 text-[10px] normal-case tracking-normal text-sky-300 ring-1 ring-sky-500/30">You.com</span>
      </h2>
      <form onSubmit={check} className="flex gap-2">
        <input
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
          placeholder="any real domain, e.g. example.com"
          className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm outline-none focus:border-sky-500"
        />
        <button disabled={busy || !domain} className="rounded-lg bg-sky-600 px-3 text-sm font-semibold text-white hover:bg-sky-500 disabled:opacity-50">
          {busy ? "…" : "Check"}
        </button>
      </form>
      {err && <p className="mt-2 text-xs text-red-300">{err}</p>}
      {res && (
        <div className="mt-2 rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs">
          <div className="flex items-center gap-2">
            <span className={`rounded px-2 py-0.5 font-bold uppercase ring-1 ${TONE[res.reputation]}`}>{res.reputation}</span>
            <span className="font-mono text-slate-300">{res._id}</span>
            <span className="ml-auto text-slate-500">{res.mode}</span>
          </div>
          <p className="mt-1 text-slate-300">{res.reason}</p>
          {res.sources.length > 0 && (
            <ul className="mt-1 space-y-0.5">
              {res.sources.map((s) => (
                <li key={s.url} className="truncate">
                  <a href={s.url} target="_blank" rel="noreferrer" className="text-sky-300 underline">
                    {s.title || s.url}
                  </a>
                </li>
              ))}
            </ul>
          )}
          {!!res.raw?.length && <p className="mt-1 text-slate-500">{res.raw.length} You.com results read</p>}
        </div>
      )}
    </div>
  );
}
