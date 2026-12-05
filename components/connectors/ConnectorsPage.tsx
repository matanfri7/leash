"use client";

import { ServiceLogo } from "@/components/brand/ServiceLogos";
import { useBo } from "@/components/shell/BoContext";
import type { ConnectorGroup, UserConnector } from "@/lib/demo/fleet";

const GROUPS: ConnectorGroup[] = [
  "Agent platforms",
  "Ad platforms",
  "Alert rails",
  "Money rails",
  "Work systems",
];

const GROUP_BLURB: Record<ConnectorGroup, string> = {
  "Agent platforms": "Claude, ChatGPT, Grok, Muse (Oasis): company agents that buy. Leash is the central gate.",
  "Ad platforms": "Meta, Instagram, Google, LinkedIn: campaign pull into Leash spend lanes.",
  "Alert rails": "Where humans hear about holds, freezes, and critical flags.",
  "Money rails": "Where approved spend actually clears.",
  "Work systems": "Budgets, vendors, and policy docs agents may read.",
};

export default function ConnectorsPage() {
  const { connectors, select, openConnect, openManage, openConnectProtect } = useBo();
  const connected = connectors.filter((c) => c.status === "connected").length;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-8 p-6 pb-28">
      <header>
        <h1 className="text-3xl font-bold tracking-tight text-[var(--leash-navy)]">What your agent can see</h1>
        <p className="mt-1 text-sm text-[var(--leash-muted)]">
          Central monitor for every AI agent that spends. {connected} of {connectors.length} connected
        </p>
      </header>

      {GROUPS.map((group) => {
        const items = connectors.filter((c) => c.group === group);
        if (!items.length) return null;
        const n = items.filter((c) => c.status === "connected").length;
        return (
          <section key={group} className="space-y-3">
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--leash-navy)]">{group}</h2>
                <span className="text-xs text-[var(--leash-muted)]">
                  {n} of {items.length}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[var(--leash-muted)]">{GROUP_BLURB[group]}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {items.map((c) => (
                <ConnectorCard
                  key={c.id}
                  c={c}
                  onSelect={() => select({ type: "connector", id: c.id, name: c.name })}
                  onConnect={() => openConnect(c)}
                  onManage={() => {
                    select({ type: "connector", id: c.id, name: c.name });
                    openManage(c.id);
                  }}
                  onProtect={() => {
                    select({ type: "connector", id: c.id, name: c.name });
                    openConnectProtect(c.id);
                  }}
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function ConnectorCard({
  c,
  onSelect,
  onConnect,
  onManage,
  onProtect,
}: {
  c: UserConnector;
  onSelect: () => void;
  onConnect: () => void;
  onManage: () => void;
  onProtect: () => void;
}) {
  return (
    <article className="flex flex-col gap-3 rounded-[12px] bg-white p-4 shadow-sm ring-1 ring-[var(--leash-border)]">
      <button type="button" className="flex items-start gap-3 text-left" onClick={onSelect}>
        <ServiceLogo kind={c.kind} size={36} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-[var(--leash-navy)]">{c.name}</span>
            {c.status === "connected" && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--leash-ok)]">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--leash-ok)]" />
                Connected
              </span>
            )}
            {c.status === "pending" && (
              <span className="text-[11px] font-medium text-[var(--leash-warn)]">Pending</span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-[var(--leash-muted)]">{c.note}</p>
        </div>
      </button>
      <p className="rounded-[9px] bg-[var(--leash-canvas)] px-2.5 py-2 text-[11px] leading-relaxed text-[var(--leash-navy)]">
        {c.useCase}
      </p>
      <div className="flex gap-2">
        {c.status === "connected" ? (
          <>
            <button
              type="button"
              className="rounded-[9px] border border-[var(--leash-border)] px-3 py-1.5 text-xs font-semibold text-[var(--leash-navy)]"
              onClick={onManage}
            >
              Manage
            </button>
            <button
              type="button"
              className={`rounded-[9px] px-3 py-1.5 text-xs font-semibold ${
                c.protected
                  ? "bg-[var(--leash-blue-soft)] text-[var(--leash-blue)]"
                  : "bg-[var(--leash-canvas)] text-[var(--leash-muted)]"
              }`}
              onClick={onProtect}
            >
              {c.protected ? "Protected" : "Not protected"}
            </button>
          </>
        ) : (
          <button
            type="button"
            className="rounded-[9px] bg-[var(--leash-navy)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--leash-blue)]"
            onClick={onConnect}
          >
            Connect
          </button>
        )}
      </div>
    </article>
  );
}
