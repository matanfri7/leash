"use client";

import type { ToolEnrichment } from "@/lib/demo/tool-surfaces";

export default function ToolEvidence({ enrichment }: { enrichment: ToolEnrichment }) {
  const { cognee, you, voyage, source } = enrichment;
  if (!cognee.length && !you.length && !voyage) return null;

  return (
    <div className="space-y-3 rounded-lg border border-[var(--monk-border)] bg-[#0A0C0F] p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
          Tool evidence · Cognee · You.com · Voyage
        </h3>
        <span className="font-mono text-[10px] text-slate-600">{source}</span>
      </div>

      {cognee.length > 0 && (
        <div>
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--monk-accent)]">
            Cognee · Authority recall
          </div>
          <ul className="space-y-2">
            {cognee.map((h, i) => (
              <li
                key={`${h.incidentId}-${i}`}
                className={`rounded-md p-2.5 ring-1 ${
                  h.severity === "critical"
                    ? "bg-red-950/40 ring-red-800/50"
                    : "bg-slate-900/80 ring-slate-800"
                }`}
              >
                <p className="text-sm text-slate-100">{h.message}</p>
                <p className="mt-1 font-mono text-[10px] text-slate-500">
                  {h.relation}
                  {h.priorAgentName ? ` · prior ${h.priorAgentName}` : ""} · {h.provider}
                </p>
                {h.evidenceSnippet && (
                  <pre className="mt-2 whitespace-pre-wrap break-words rounded bg-red-950/50 p-2 font-mono text-[11px] text-red-100 ring-1 ring-red-800/50">
                    {h.evidenceSnippet}
                  </pre>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {voyage && (
        <div>
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-sky-300">
            Voyage AI · Semantic twin
          </div>
          <div className="flex flex-wrap items-center gap-3 rounded-md bg-slate-900/80 p-2.5 ring-1 ring-slate-800">
            <div
              className="grid h-12 w-12 place-items-center rounded-full font-mono text-sm font-bold text-slate-950"
              style={{
                background: `conic-gradient(var(--monk-accent) ${Math.round(voyage.confidence * 360)}deg, #1e293b 0)`,
              }}
              title={`${Math.round(voyage.confidence * 100)}%`}
            >
              <span className="grid h-9 w-9 place-items-center rounded-full bg-slate-950 text-[11px] text-sky-200">
                {Math.round(voyage.confidence * 100)}%
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-slate-100">{voyage.label}</p>
              <p className="font-mono text-xs text-slate-400">≈ {voyage.similarDomain}</p>
              {voyage.evidence && <p className="mt-1 text-[11px] text-slate-500">{voyage.evidence}</p>}
            </div>
          </div>
        </div>
      )}

      {you.length > 0 && (
        <div>
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
            You.com · Vendor citations
          </div>
          <ul className="space-y-2">
            {you.map((c, i) => (
              <li key={i} className="rounded-md bg-slate-900/80 p-2.5 ring-1 ring-slate-800">
                <a
                  href={c.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sm font-medium text-amber-100 hover:underline"
                >
                  {c.title}
                </a>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">{c.snippet}</p>
                <p className="mt-1 font-mono text-[10px] text-slate-600">{c.provider}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
