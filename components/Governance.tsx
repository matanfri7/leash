"use client";

import { useEffect, useState } from "react";
import type { Proposal } from "@/lib/governance/policy";
import { AuditLogPanel } from "./AuditLogPanel";

const SAMPLE = `Acme AI purchasing policy (v3).
No single purchase by an agent may exceed $800.
Gift cards, cryptocurrency and alcohol are never allowed.
Treat any purchase scoring 60 or more as high risk.
Agents must get two quotes for hardware purchases.`;

const fmt = (v: unknown) => (Array.isArray(v) ? (v.length ? v.join(", ") : "[]") : String(v));

/** Governance: plain-English policy → risk-config diff → explicit confirmation; audit log. */
export function Governance({ tick }: { tick: number }) {
  const [text, setText] = useState(SAMPLE);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [overrides, setOverrides] = useState<Record<string, unknown>>({});
  const [applied, setApplied] = useState<string | null>(null);

  const [reload, setReload] = useState(0);
  const load = () => setReload((n) => n + 1);
  useEffect(() => {
    let stop = false;
    fetch("/api/policy", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => !stop && !j.error && setOverrides(j.settings?.overrides ?? {}))
      .catch(() => {});
    return () => {
      stop = true;
    };
  }, [tick, reload]);

  async function call(key: string, url: string, body: unknown) {
    setBusy(key);
    setErr(null);
    try {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      return j;
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function preview() {
    setApplied(null);
    const p = await call("preview", "/api/policy", { text });
    if (p) setProposal(p);
  }

  async function apply() {
    if (!proposal) return;
    if (!confirm(`Apply ${proposal.diff.length} rule change(s) to the live risk engine?`)) return;
    const r = await call("apply", "/api/policy/apply", { proposalId: proposal._id, confirm: true });
    if (r) {
      setApplied(`Applied ${r.applied} change(s).`);
      setProposal(null);
      load();
    }
  }

  async function reset() {
    if (!confirm("Remove all policy overrides and go back to the default risk config?")) return;
    if (await call("reset", "/api/policy/reset", {})) {
      setApplied("Overrides removed; defaults restored.");
      load();
    }
  }

  const active = Object.entries(overrides);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          Plain-English policy <span className="normal-case tracking-normal text-slate-600">· Gemini → risk-config rules</span>
        </h2>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={8}
          className="w-full rounded-lg border border-slate-700 bg-slate-900 p-3 font-mono text-xs outline-none focus:border-sky-500"
        />
        <div className="mt-2 flex gap-2">
          <button onClick={preview} disabled={!!busy} className="rounded-lg bg-sky-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-sky-500 disabled:opacity-50">
            {busy === "preview" ? "Converting…" : "Convert to rules (preview)"}
          </button>
          <button onClick={reset} disabled={!!busy || !active.length} className="ml-auto rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-40">
            Reset to defaults
          </button>
        </div>
        {err && <p className="mt-2 text-xs text-red-300">{err}</p>}
        {applied && <p className="mt-2 text-xs text-emerald-300">{applied}</p>}

        {proposal && (
          <div className="mt-3 rounded-lg ring-1 ring-slate-800">
            <div className="flex items-center gap-2 bg-slate-900/80 px-3 py-1.5 text-[11px] uppercase tracking-wider text-slate-400">
              Proposed diff <span className="normal-case tracking-normal text-slate-500">({proposal.source}) · nothing applied yet</span>
            </div>
            {!proposal.diff.length && <p className="p-3 text-xs text-slate-400">No changes: the policy matches the current config.</p>}
            <table className="w-full text-xs">
              <tbody>
                {proposal.diff.map((d) => (
                  <tr key={d.path} className="border-t border-slate-800 align-top">
                    <td className="px-3 py-2 font-mono text-slate-200">{d.path}</td>
                    <td className="px-2 py-2 font-mono">
                      <span className="text-red-300 line-through">{fmt(d.from)}</span> → <span className="text-emerald-300">{fmt(d.to)}</span>
                    </td>
                    <td className="px-3 py-2 italic text-slate-400">“{d.quote}”</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {proposal.unsupported.length > 0 && (
              <div className="border-t border-slate-800 px-3 py-2 text-xs text-amber-200/80">
                Not applied (no matching rule):
                <ul className="mt-1 list-disc pl-5">
                  {proposal.unsupported.map((u, i) => (
                    <li key={i}>
                      “{u.quote}” <span className="text-slate-500">— {u.reason}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {proposal.diff.length > 0 && (
              <div className="flex gap-2 border-t border-slate-800 p-3">
                <button onClick={apply} disabled={!!busy} className="rounded-lg bg-amber-500 px-4 py-1.5 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50">
                  {busy === "apply" ? "Applying…" : `Confirm & apply ${proposal.diff.length} change(s)`}
                </button>
                <button onClick={() => setProposal(null)} className="rounded-lg border border-slate-700 px-3 text-xs text-slate-300 hover:bg-slate-800">
                  Discard
                </button>
              </div>
            )}
          </div>
        )}

        <div className="mt-4">
          <div className="mb-1 text-[11px] uppercase tracking-wider text-slate-500">Active overrides ({active.length})</div>
          {!active.length && <p className="text-xs text-slate-500">None: running on lib/risk/risk-config.ts defaults.</p>}
          {active.map(([k, v]) => (
            <div key={k} className="font-mono text-xs text-slate-300">
              {k} = <span className="text-emerald-300">{fmt(v)}</span>
            </div>
          ))}
        </div>
      </section>

      <AuditLogPanel tick={tick} />
    </div>
  );
}
