"use client";

import { useEffect, useState } from "react";
import {
  DEMO_CONNECTORS,
  DEMO_MEMORY_INCIDENTS,
  loadConnectors,
  loadMemoryIncidents,
  type MemoryIncident,
  type McpConnector,
  type McpConnectorStatus,
} from "@/lib/demo/connectors";
import { MONK } from "@/lib/demo/monk";

const STATUS: Record<McpConnectorStatus, string> = {
  healthy: "bg-emerald-500/15 text-[var(--monk-accent)] ring-emerald-500/35",
  degraded: "bg-amber-500/15 text-amber-300 ring-amber-500/40",
  down: "bg-red-500/15 text-red-300 ring-red-500/40",
  disabled: "bg-slate-500/15 text-slate-400 ring-slate-500/40",
};

export default function ConnectorsPage() {
  const [connectors, setConnectors] = useState<McpConnector[]>(DEMO_CONNECTORS);
  const [incidents, setIncidents] = useState<MemoryIncident[]>(DEMO_MEMORY_INCIDENTS);
  const [source, setSource] = useState<"live" | "demo">("demo");

  useEffect(() => {
    let stop = false;
    async function load() {
      const [c, m] = await Promise.all([loadConnectors(), loadMemoryIncidents()]);
      if (stop) return;
      setConnectors(c.connectors);
      setIncidents(m.incidents);
      setSource(c.source === "live" || m.source === "live" ? "live" : "demo");
    }
    load();
    const t = setInterval(load, 5000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, []);

  const cognee = connectors.find((c) => c.id === "cognee-fleet-memory");
  const you = connectors.find((c) => c.id === "you-reputation");
  const voyage = connectors.find((c) => c.id === "voyage-embeddings");

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col gap-6 p-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-50">MCP Connectors</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-400">
            Monk agents only call approved MCP servers — ERP, payments, browse, and sponsor tools Cognee / You.com /
            Voyage. Same trust model as deterministic guardrails on Julia & Ryan playbooks.
          </p>
        </div>
        <span className="rounded-md bg-[#0a0c0f] px-2.5 py-1 font-mono text-[11px] text-slate-400 ring-1 ring-[var(--monk-border)]">
          data: {source}
        </span>
      </header>

      {cognee && (
        <section className="rounded-xl border border-emerald-800/45 bg-gradient-to-br from-emerald-950/35 to-[var(--monk-panel)] p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--monk-accent)]">
                Cognee prize surface · Veljko
              </p>
              <h2 className="mt-1 text-xl font-bold text-slate-50">{cognee.name}</h2>
              <p className="mt-2 max-w-3xl text-sm text-slate-300">{cognee.blurb}</p>
            </div>
            <span className={`rounded px-2 py-0.5 text-[11px] font-bold uppercase ring-1 ${STATUS[cognee.status]}`}>
              {cognee.status}
            </span>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            <Meta label="Endpoint" value={cognee.endpoint ?? "—"} mono />
            <Meta label="Dataset" value="fleet-fraud" mono />
            <Meta label="Bound" value="payables + Julia/Ryan" mono />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {cognee.tools.map((t) => (
              <span
                key={t.name}
                className="rounded-md bg-[#0a0c0f]/80 px-3 py-1.5 font-mono text-xs text-emerald-200 ring-1 ring-emerald-900/50"
                title={t.description}
              >
                {t.name}
              </span>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {you && (
          <article className="rounded-xl border border-amber-900/40 bg-[var(--monk-panel)] p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-semibold text-slate-100">{you.name}</h3>
              <span className={`rounded px-2 py-0.5 text-[11px] font-bold uppercase ring-1 ${STATUS[you.status]}`}>
                {you.status}
              </span>
            </div>
            <p className="mt-1 text-[11px] uppercase tracking-wider text-amber-400/90">You.com · Patrick</p>
            <p className="mt-2 text-sm text-slate-300">{you.blurb}</p>
            <p className="mt-3 font-mono text-[11px] text-slate-500">surfaced in Live Ops evidence drawer</p>
          </article>
        )}
        {voyage && (
          <article className="rounded-xl border border-sky-900/40 bg-[var(--monk-panel)] p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-semibold text-slate-100">{voyage.name}</h3>
              <span className={`rounded px-2 py-0.5 text-[11px] font-bold uppercase ring-1 ${STATUS[voyage.status]}`}>
                {voyage.status}
              </span>
            </div>
            <p className="mt-1 text-[11px] uppercase tracking-wider text-sky-400/90">Voyage AI · semantic twin</p>
            <p className="mt-2 text-sm text-slate-300">{voyage.blurb}</p>
            <p className="mt-3 font-mono text-[11px] text-slate-500">confidence chip on lookalike carts</p>
          </article>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Full registry</h2>
          {connectors.map((c) => (
            <article key={c.id} className="rounded-xl border border-[var(--monk-border)] bg-[var(--monk-panel)]/90 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-slate-100">{c.name}</h3>
                  <p className="text-xs text-slate-500">
                    {c.sponsor ?? "internal"} · {c.transport}
                    {c.endpoint ? ` · ${c.endpoint}` : ""}
                  </p>
                </div>
                <span className={`rounded px-2 py-0.5 text-[11px] font-bold uppercase ring-1 ${STATUS[c.status]}`}>
                  {c.status}
                </span>
              </div>
              <p className="mt-2 text-sm text-slate-300">{c.blurb}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {c.tools.map((t) => (
                  <span key={t.name} className="rounded bg-[#0a0c0f] px-2 py-0.5 font-mono text-[11px] text-slate-300">
                    {t.name}
                  </span>
                ))}
              </div>
            </article>
          ))}
        </section>

        <section>
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
            Fraud memory · Cognee recall
          </h2>
          <div className="space-y-3">
            {!incidents.length && (
              <p className="rounded-xl border border-dashed border-[var(--monk-border)] p-4 text-center text-sm text-slate-500">
                No fleet incidents. Run demo:2 to remember a scam.
              </p>
            )}
            {incidents.map((inc) => (
              <article
                key={inc.id}
                className="rounded-xl border border-red-900/50 bg-red-950/20 p-4 ring-1 ring-red-900/30"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] uppercase tracking-wider text-red-300/80">
                  <span>Remembered</span>
                  <span className="font-mono normal-case tracking-normal text-slate-500">
                    {new Date(inc.rememberedAt).toLocaleTimeString("en-US", { hour12: false })}
                  </span>
                </div>
                <p className="mt-1 text-sm font-semibold text-slate-100">
                  {inc.sourceAgentName} · {inc.merchantDomain}
                </p>
                {inc.brandImitated && (
                  <p className="text-xs text-slate-400">Imitated brand: {inc.brandImitated}</p>
                )}
                <div className="mt-2 flex flex-wrap gap-1">
                  {inc.signalCodes.map((code) => (
                    <span key={code} className="rounded bg-[#0a0c0f] px-1.5 py-0.5 font-mono text-[10px] text-red-200">
                      {code}
                    </span>
                  ))}
                </div>
                {inc.evidenceSnippet && (
                  <pre className="mt-3 whitespace-pre-wrap break-words rounded bg-red-950/60 p-2 font-mono text-[11px] text-red-100 ring-1 ring-red-800/60">
                    {inc.evidenceSnippet}
                  </pre>
                )}
                <p className="mt-3 text-xs text-slate-400">
                  Why {MONK.company} cares: same injection pattern must never bypass Julia/Ryan playbook handoffs or
                  payables carts.
                </p>
              </article>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function Meta({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="rounded-lg bg-[#0a0c0f]/70 px-3 py-2 ring-1 ring-[var(--monk-border)]">
      <div className="text-[10px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className={`mt-0.5 truncate text-sm text-slate-200 ${mono ? "font-mono text-xs" : ""}`}>{value}</div>
    </div>
  );
}
