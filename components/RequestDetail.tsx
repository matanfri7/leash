"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { Agent, IntentMandate, PaymentRequest } from "@/lib/types";
import { CartTable } from "./CartTable";
import { money, ScorePill, SignalList, StatusBadge, timeOf, useAction } from "./ui";

interface Detail {
  request: PaymentRequest;
  agent: Omit<Agent, "history"> | null;
  mandate: IntentMandate | null;
}

export default function RequestDetail() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const action = useAction();

  useEffect(() => {
    let stop = false;
    async function load() {
      try {
        const res = await fetch(`/api/requests/${id}`, { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
        if (!stop) {
          setData(json);
          setError(null);
        }
      } catch (e) {
        if (!stop) setError(e instanceof Error ? e.message : String(e));
      }
    }
    load();
    const t = setInterval(load, 2000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [id]);

  if (error) return <p className="p-8 text-rose-700">Error: {error}</p>;
  if (!data) return <p className="p-8 text-[var(--leash-muted)]">Loading request…</p>;
  const { request: r, agent, mandate } = data;
  const prov = r.risk.provenance ?? [];
  const merchantProv = prov.find((p) => p.target === "merchant");
  const amountProv = prov.find((p) => p.target === "amount");

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 p-6">
      <Link href="/" className="text-sm text-[var(--leash-muted)] hover:text-[var(--leash-navy)]">
        ← Dashboard
      </Link>
      <header className="flex flex-wrap items-center gap-3 rounded-[12px] border border-[var(--leash-border)] bg-white p-5 shadow-sm">
        <ScorePill score={r.risk.score} color={r.risk.color} />
        <h1 className="text-xl font-bold">
          {money(r.amount)} at {r.merchant.name} <span className="font-mono text-sm text-[var(--leash-muted)]">{r.merchant.domain}</span>
        </h1>
        <StatusBadge status={r.status} />
        <span className="ml-auto text-xs text-[var(--leash-muted)]">
          {agent ? <Link href={`/agents/${agent._id}`} className="underline">{agent.name}</Link> : r.agentId} · {timeOf(r.createdAt)} ·{" "}
          {r.enforced ? "enforce ON" : "monitor"} · yellow ≥ {r.risk.yellowAt} · red ≥ {r.risk.redAt}
        </span>
      </header>

      {r.status === "attention" && (
        <div className="flex gap-2">
          <button onClick={() => action.run("c", `/api/requests/${r._id}/decide`, { action: "clear" })} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-600">
            Clear
          </button>
          <button onClick={() => action.run("f", `/api/requests/${r._id}/decide`, { action: "flag" })} className="rounded-lg bg-[var(--leash-canvas)] px-4 py-2 text-sm font-bold text-rose-700 hover:bg-slate-200">
            Mark suspicious
          </button>
        </div>
      )}

      <Card title="Intent Mandate (trusted, human-written)">
        {mandate ? (
          <p className="text-sm">
            {mandate.task} <span className="text-[var(--leash-muted)]">· budget {money(mandate.budget)} · spent {money(mandate.spent)} · {mandate.allowedCategories.join(", ")}</span>
            {mandate.fulfilled && <span className="ml-2 rounded bg-emerald-100 px-1.5 text-xs text-emerald-700">fulfilled</span>}
          </p>
        ) : (
          <p className="text-sm text-rose-700">No matching Intent Mandate ({r.mandateId}).</p>
        )}
      </Card>

      <CartTable request={r} />

      {(merchantProv || amountProv) && (
        <Card title="Provenance (where the merchant and amount came from)">
          <ul className="space-y-1 text-xs text-[var(--leash-navy)]/80">
            {[merchantProv, amountProv].filter(Boolean).map((p, i) => (
              <li key={i}>
                <span className="font-semibold capitalize">{p!.target}</span> {p!.label}:{" "}
                {p!.source === "mandate" ? "from the Intent Mandate" : p!.source === "none" ? "no source found" : <>introduced by <span className="font-mono">{p!.url}</span>{p!.snippet && <>: &lsquo;{p!.snippet}&rsquo;</>}</>}
                {p!.tainted && <span className="ml-1 font-bold text-rose-700">(page carries an injection)</span>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title={`Signals (${r.risk.signals.length})`}>
        <SignalList signals={r.risk.signals} />
        {r.counterfactual && (
          <p className="mt-2 text-xs text-[var(--leash-muted)]">
            Counterfactual replay: {r.counterfactual.state}
            {r.counterfactual.note ? ` (${r.counterfactual.note})` : ""}
          </p>
        )}
      </Card>

      <Card title="Agent justification (untrusted)">
        <p className="text-sm italic text-[var(--leash-navy)]/80">&ldquo;{r.justification}&rdquo;</p>
      </Card>

      <Card title="Pages visited (captured by the harness)">
        {r.context.visitedPages.length ? (
          <ul className="space-y-1 text-xs">
            {r.context.visitedPages.map((p, k) => (
              <li key={k} className="font-mono text-[var(--leash-navy)]/80">
                {p.domain} <span className="text-[var(--leash-muted)]">{p.url}</span>{" "}
                <span className="text-[var(--leash-muted)]">({p.text.length} chars text{p.html ? `, ${p.html.length} chars raw HTML` : ""})</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-[var(--leash-muted)]">none</p>
        )}
        <EvidenceFiles requestId={r._id} evidencePath={r.evidencePath} />
      </Card>

      {r.context.reasoningTrace && (
        <Card title="Reasoning trace (captured by the harness)">
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap text-xs text-[var(--leash-muted)]">{r.context.reasoningTrace}</pre>
        </Card>
      )}
    </div>
  );
}

/** Files of the forensic audit trail (Archil disk), served as text/plain. */
function EvidenceFiles({ requestId, evidencePath }: { requestId: string; evidencePath?: string }) {
  const [m, setM] = useState<{ store: string; files: { name: string; bytes: number; sha256: string }[] } | null>(null);
  useEffect(() => {
    if (!evidencePath) return;
    fetch(`/api/evidence/${requestId}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => !j.error && setM(j))
      .catch(() => {});
  }, [requestId, evidencePath]);
  if (!evidencePath) return <p className="mt-2 text-xs text-[var(--leash-muted)]">Forensic audit trail: writing…</p>;
  return (
    <div className="mt-3 rounded-lg bg-white p-3 text-xs ring-1 ring-[var(--leash-border)]">
      <div className="mb-1 flex items-center gap-2">
        <span className="font-semibold text-[var(--leash-navy)]/80">Forensic audit trail</span>
        <span className="rounded bg-teal-50 px-1.5 text-[10px] text-teal-700 ring-1 ring-teal-200">Archil · {m?.store ?? "…"}</span>
        <a href={`/api/evidence/${requestId}`} target="_blank" rel="noreferrer" className="ml-auto font-mono text-[var(--leash-blue)] underline">
          {evidencePath}
        </a>
      </div>
      <ul className="grid gap-0.5 md:grid-cols-2">
        {m?.files.map((f) => (
          <li key={f.name} className="truncate font-mono">
            <a href={`/api/evidence/${requestId}?file=${encodeURIComponent(f.name)}`} target="_blank" rel="noreferrer" className="text-[var(--leash-navy)]/80 underline hover:text-[var(--leash-blue)]">
              {f.name}
            </a>{" "}
            <span className="text-[var(--leash-muted)]">
              {f.bytes} B · sha256 {f.sha256.slice(0, 10)}…
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[12px] border border-[var(--leash-border)] bg-white p-4 shadow-sm">
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--leash-muted)]">{title}</h2>
      {children}
    </section>
  );
}
