"use client";

import { useMemo, useState } from "react";
import { money, timeOf, useAction } from "./ui";
import { useBo } from "@/components/shell/BoContext";
import { DEPTS, type AgentPlatform, type DeptId, type FleetAgent } from "@/lib/demo/fleet";

const PLATFORM_LABEL: Record<AgentPlatform, string> = {
  claude: "Claude",
  chatgpt: "ChatGPT",
  grok: "Grok",
};

const PLATFORM_TINT: Record<AgentPlatform, string> = {
  claude: "bg-[#f5efe6] text-[#8B5E3C]",
  chatgpt: "bg-[#e8f5ef] text-[#0f9f6e]",
  grok: "bg-[#efe9ff] text-[#6d28d9]",
};

const HOLD_REASONS = [
  "Over daily pacing vs mandate",
  "New merchant domain, needs human eyes",
  "Amount above review threshold",
  "Vendor mismatch vs NetSuite",
  "Lookalike domain risk",
];

type GroupBy = "dept" | "platform";

function holdReason(id: string, merchant: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h + id.charCodeAt(i) * (i + 1)) % 997;
  if (merchant.includes("lookalike") || merchant.includes(".ru")) return "Lookalike / risky domain";
  return HOLD_REASONS[h % HOLD_REASONS.length]!;
}

type ConfirmDecide = {
  id: string;
  intent: "approved" | "declined";
  amount: number;
  merchant: string;
  agentName: string;
};

export default function Dashboard() {
  const { agents: fleet, purchases, openProtectModal, resolvePurchase, resolveHeld, select, spendToday } = useBo();
  const [groupBy, setGroupBy] = useState<GroupBy>("dept");
  const [openDept, setOpenDept] = useState<string | null>("marketing");
  const [decideConfirm, setDecideConfirm] = useState<ConfirmDecide | null>(null);
  const action = useAction();

  /** Unified Needs you queue: held payments + critical/warn signals, critical first */
  const attention = useMemo(() => {
    type Item =
      | {
          kind: "held";
          id: string;
          priority: number;
          agent?: FleetAgent;
          amount: number;
          merchant: string;
          at: number;
          happened: string;
          why: string;
          doNext: string;
          overBudget: number;
          overReview: number;
          remaining: number;
          reviewLimit: number;
          budget: number;
        }
      | {
          kind: "signal";
          id: string;
          priority: number;
          agent: FleetAgent;
          severity: "critical" | "warn";
          happened: string;
          why: string;
          doNext: string;
          at: string;
        };

    const heldItems: Item[] = purchases
      .filter((p) => p.status === "held")
      .map((p) => {
        const agent = fleet.find((a) => a.id === p.agentId);
        const budget = agent?.budget ?? 0;
        const spent = agent?.spent ?? 0;
        const remaining = Math.max(0, budget - spent);
        const reviewLimit = agent?.settings.requireReviewAbove ?? 0;
        const overBudget = Math.max(0, Math.round(p.amount - remaining));
        const overReview = Math.max(0, Math.round(p.amount - reviewLimit));
        const critical =
          p.amount >= 500 ||
          overBudget > 0 ||
          /lookalike|\.ru|giftcard/i.test(p.merchant) ||
          !!agent?.recentFlags.some((f) => f.severity === "critical");
        const reason = holdReason(p.id, p.merchant);
        return {
          kind: "held" as const,
          id: p.id,
          priority: critical ? 0 : p.amount >= 250 ? 1 : 2,
          agent,
          amount: p.amount,
          merchant: p.merchant,
          at: p.at,
          happened: `${agent?.name ?? "An agent"} tried to spend ${money(p.amount)} at ${p.merchant}.`,
          why: `${reason}. Until you decide, the charge stays on hold.`,
          doNext: "Approve to let it clear, or Deny to block it.",
          overBudget,
          overReview,
          remaining: Math.round(remaining),
          reviewLimit,
          budget,
        };
      });

    const signalItems: Item[] = fleet.flatMap((a) =>
      a.recentFlags
        .filter((f) => f.severity === "critical" || f.severity === "warn")
        .map((f) => {
          const critical = f.severity === "critical";
          const why =
            critical
              ? "This can burn budget or bypass Leash if Protect is weak."
              : "Worth a quick Protect check before it becomes a hold.";
          return {
            kind: "signal" as const,
            id: `${a.id}-${f.id}`,
            priority: critical ? 0 : 3,
            agent: a,
            severity: f.severity as "critical" | "warn",
            happened: `${a.name}: ${f.label}`,
            why,
            doNext: a.protected ? "Open Protect settings to tighten limits." : "Turn on Protect for this agent.",
            at: f.at,
          };
        }),
    );

    // One signal per agent max (prefer critical), then held
    const seenAgent = new Set<string>();
    const uniqueSignals = signalItems
      .sort((a, b) => a.priority - b.priority)
      .filter((s) => {
        if (s.kind !== "signal") return true;
        if (seenAgent.has(s.agent.id)) return false;
        seenAgent.add(s.agent.id);
        return true;
      });

    return [...heldItems, ...uniqueSignals]
      .sort((a, b) => a.priority - b.priority)
      .slice(0, 8);
  }, [purchases, fleet]);

  const protectedN = fleet.filter((a) => a.protected).length;
  const heldN = attention.filter((a) => a.kind === "held").length;

  const groups = useMemo(() => {
    if (groupBy === "platform") {
      return (["claude", "chatgpt", "grok"] as AgentPlatform[]).map((id) => ({
        id,
        name: PLATFORM_LABEL[id],
        color: id === "claude" ? "#8B5E3C" : id === "chatgpt" ? "#0f9f6e" : "#6d28d9",
        agents: fleet.filter((a) => a.platform === id),
      }));
    }
    return DEPTS.map((d) => ({
      id: d.id,
      name: d.name,
      color: d.color,
      agents: fleet.filter((a) => a.deptId === d.id),
    }));
  }, [fleet, groupBy]);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 p-6 pb-28">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--leash-navy)]">Live activity</h1>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-[var(--leash-muted)]">
            <span className="live-dot h-2 w-2 rounded-full bg-[var(--leash-ok)]" />
            Exceptions beside your agents
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="rounded-[10px] bg-white px-3 py-1.5 text-center shadow-sm ring-1 ring-[var(--leash-border)]">
            <div className="font-mono text-sm font-bold text-[var(--leash-navy)]">{money(Math.round(spendToday))}</div>
            <div className="text-[10px] uppercase tracking-wide text-[var(--leash-muted)]">Today</div>
          </div>
          <div className="rounded-[10px] bg-white px-3 py-1.5 text-center shadow-sm ring-1 ring-[var(--leash-border)]">
            <div className="font-mono text-sm font-bold text-[var(--leash-warn)]">{heldN}</div>
            <div className="text-[10px] uppercase tracking-wide text-[var(--leash-muted)]">Held</div>
          </div>
          <div className="rounded-[10px] bg-white px-3 py-1.5 text-center shadow-sm ring-1 ring-[var(--leash-border)]">
            <div className="font-mono text-sm font-bold text-[var(--leash-ok)]">
              {protectedN}/{fleet.length}
            </div>
            <div className="text-[10px] uppercase tracking-wide text-[var(--leash-muted)]">Protected</div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (confirm("Freeze every payment agent now?")) action.run("kill", "/api/kill-switch");
            }}
            className="rounded-[10px] bg-[var(--leash-danger)] px-3 py-2 text-xs font-bold text-white"
          >
            Stop all
          </button>
        </div>
      </header>

      {/* Two columns: Needs you | Agents */}
      <div className="grid min-h-0 flex-1 gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
        <section className="flex min-h-0 flex-col gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[var(--leash-navy)]">
              Needs you{" "}
              {attention.length > 0 && (
                <span className="text-[var(--leash-warn)]">
                  ({heldN} held{attention.length > heldN ? ` · ${attention.length - heldN} alerts` : ""})
                </span>
              )}
            </h2>
            <p className="text-xs text-[var(--leash-muted)]">Held payments and Protect alerts</p>
          </div>

          {!attention.length ? (
            <div className="rounded-[14px] border border-dashed border-[var(--leash-border)] bg-white p-5 text-sm text-[var(--leash-muted)]">
              <p className="font-medium text-[var(--leash-navy)]">You&apos;re clear</p>
              <p className="mt-1 text-xs leading-relaxed">
                Held payments and serious Protect warnings show up here. Approve, Deny, or open Protect when
                something needs a human.
              </p>
            </div>
          ) : (
            <div className="max-h-[72vh] space-y-3 overflow-y-auto pr-1">
              {attention.map((item) => {
                const isCritical = item.priority === 0;
                if (item.kind === "held") {
                  return (
                    <article
                      key={item.id}
                      className={`rounded-[14px] bg-white p-4 shadow-sm ring-1 ${
                        isCritical ? "ring-rose-200" : "ring-amber-200/80"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            isCritical ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {isCritical ? "Critical hold" : "Hold"}
                        </span>
                        <span className="font-mono text-[10px] text-[var(--leash-muted)]">{timeOf(item.at)}</span>
                      </div>
                      <p className="mt-2 text-sm font-semibold text-[var(--leash-navy)]">{item.happened}</p>
                      <p className="mt-1 text-xs leading-relaxed text-[var(--leash-muted)]">{item.why}</p>

                      <div className="mt-3 space-y-1.5 rounded-[10px] bg-[var(--leash-canvas)] px-3 py-2.5 text-xs">
                        <div className="flex justify-between gap-2">
                          <span className="text-[var(--leash-muted)]">Mandate remaining</span>
                          <span className="font-mono font-semibold text-[var(--leash-navy)]">
                            {money(item.remaining)} of {money(item.budget)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-[var(--leash-muted)]">vs mandate</span>
                          <span
                            className={`font-mono font-semibold ${
                              item.overBudget > 0 ? "text-rose-700" : "text-[var(--leash-ok)]"
                            }`}
                          >
                            {item.overBudget > 0
                              ? `${money(item.overBudget)} over budget`
                              : `${money(item.remaining - item.amount)} under budget`}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-[var(--leash-muted)]">vs review limit ({money(item.reviewLimit)})</span>
                          <span
                            className={`font-mono font-semibold ${
                              item.overReview > 0 ? "text-rose-700" : "text-[var(--leash-ok)]"
                            }`}
                          >
                            {item.overReview > 0
                              ? `${money(item.overReview)} over limit`
                              : `${money(item.reviewLimit - item.amount)} under limit`}
                          </span>
                        </div>
                      </div>

                      <p className="mt-2 text-xs font-medium text-[var(--leash-navy)]">{item.doNext}</p>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setDecideConfirm({
                              id: item.id,
                              intent: "approved",
                              amount: item.amount,
                              merchant: item.merchant,
                              agentName: item.agent?.name ?? "this agent",
                            })
                          }
                          className="rounded-[10px] bg-[var(--leash-navy)] px-4 py-2 text-xs font-bold text-white"
                        >
                          Approve payment
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDecideConfirm({
                              id: item.id,
                              intent: "declined",
                              amount: item.amount,
                              merchant: item.merchant,
                              agentName: item.agent?.name ?? "this agent",
                            })
                          }
                          className="rounded-[10px] px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                        >
                          Deny
                        </button>
                      </div>
                    </article>
                  );
                }
                return (
                  <article
                    key={item.id}
                    className={`rounded-[14px] bg-white p-4 shadow-sm ring-1 ${
                      item.severity === "critical" ? "ring-rose-200" : "ring-[var(--leash-border)]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          item.severity === "critical"
                            ? "bg-rose-100 text-rose-800"
                            : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        {item.severity === "critical" ? "Critical" : "Warning"}
                      </span>
                      <span className="text-[10px] text-[var(--leash-muted)]">{item.at}</span>
                    </div>
                    <p className="mt-2 text-sm font-semibold text-[var(--leash-navy)]">{item.happened}</p>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--leash-muted)]">{item.why}</p>
                    <p className="mt-2 text-xs font-medium text-[var(--leash-navy)]">{item.doNext}</p>
                    <button
                      type="button"
                      className="mt-3 rounded-[10px] bg-[var(--leash-navy)] px-4 py-2 text-xs font-bold text-white"
                      onClick={() => {
                        select({ type: "agent", id: item.agent.id, name: item.agent.name });
                        openProtectModal(
                          item.agent.id,
                          item.agent.protected ? "settings" : "protect",
                        );
                      }}
                    >
                      {item.agent.protected ? "Open Protect settings" : "Turn on Protect"}
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* RIGHT: Agents */}
        <section className="flex min-h-0 flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[var(--leash-navy)]">Agents</h2>
              <p className="text-xs text-[var(--leash-muted)]">Group and open Protect</p>
            </div>
            <div className="flex rounded-[10px] bg-white p-0.5 ring-1 ring-[var(--leash-border)]">
              {(
                [
                  ["dept", "Dept"],
                  ["platform", "Platform"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setGroupBy(id)}
                  className={`rounded-[8px] px-2.5 py-1 text-[11px] font-medium ${
                    groupBy === id
                      ? "bg-[var(--leash-navy)] text-white"
                      : "text-[var(--leash-muted)] hover:text-[var(--leash-navy)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[70vh] space-y-2 overflow-y-auto pr-1">
            {groups.map((g) => {
              if (!g.agents.length) return null;
              const open = openDept === g.id;
              const spent = g.agents.reduce((s, a) => s + a.spent, 0);
              const budget = g.agents.reduce((s, a) => s + a.budget, 0);
              const prot = g.agents.filter((a) => a.protected).length;
              return (
                <div
                  key={g.id}
                  className="overflow-hidden rounded-[14px] bg-white shadow-sm ring-1 ring-[var(--leash-border)]"
                >
                  <button
                    type="button"
                    onClick={() => setOpenDept(open ? null : g.id)}
                    className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left hover:bg-[var(--leash-canvas)]/60"
                  >
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: g.color }} />
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--leash-navy)]">
                      {g.name}
                    </span>
                    <span className="font-mono text-[10px] text-[var(--leash-muted)]">
                      {money(Math.round(spent))}
                    </span>
                    <span className="text-[10px] text-[var(--leash-muted)]">
                      {prot}/{g.agents.length}
                    </span>
                    <span className="text-[var(--leash-muted)]">{open ? "▾" : "▸"}</span>
                  </button>
                  {open && (
                    <div className="space-y-1.5 border-t border-[var(--leash-border)] bg-[var(--leash-canvas)]/40 p-2">
                      {g.agents.map((a, i) => (
                        <AgentChip key={a.id} agent={a} delay={i * 30} />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {decideConfirm && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgba(20,38,83,0.45)] p-4">
          <div
            role="dialog"
            aria-modal
            className="w-full max-w-md rounded-[16px] bg-white p-6 shadow-xl"
          >
            <h2 className="text-lg font-bold text-[var(--leash-navy)]">
              {decideConfirm.intent === "approved" ? "Approve this spend?" : "Deny this spend?"}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[var(--leash-navy)]">
              {decideConfirm.intent === "approved"
                ? `Are you sure you want to approve spending ${money(decideConfirm.amount)} on ${decideConfirm.merchant} for ${decideConfirm.agentName}?`
                : `Are you sure you want to deny spending ${money(decideConfirm.amount)} on ${decideConfirm.merchant} for ${decideConfirm.agentName}?`}
            </p>
            <div className="mt-6 flex gap-2">
              <button
                type="button"
                onClick={() => setDecideConfirm(null)}
                className="flex-1 rounded-[12px] border border-[var(--leash-border)] py-2.5 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  // Always resolve against the live held registry by id
                  const acted = resolveHeld(decideConfirm.intent, { purchaseId: decideConfirm.id });
                  if (!acted.length) {
                    // id race: fall back to matching merchant+amount still held
                    const live = purchases.find(
                      (p) =>
                        p.status === "held" &&
                        p.merchant === decideConfirm.merchant &&
                        p.amount === decideConfirm.amount,
                    );
                    if (live) resolveHeld(decideConfirm.intent, { purchaseId: live.id });
                    else resolvePurchase(decideConfirm.id, decideConfirm.intent);
                  }
                  setDecideConfirm(null);
                }}
                className={`flex-1 rounded-[12px] py-2.5 text-sm font-semibold text-white ${
                  decideConfirm.intent === "approved" ? "bg-[var(--leash-navy)]" : "bg-rose-600"
                }`}
              >
                {decideConfirm.intent === "approved" ? "Yes, approve" : "Yes, deny"}
              </button>
            </div>
          </div>
          <button
            type="button"
            className="absolute inset-0 -z-10"
            aria-label="Cancel"
            onClick={() => setDecideConfirm(null)}
          />
        </div>
      )}
    </div>
  );
}

function AgentChip({ agent, delay }: { agent: FleetAgent; delay: number }) {
  const { openProtectModal, select, setMapView } = useBo();
  const pct = Math.min(100, Math.round((agent.spent / Math.max(1, agent.budget)) * 100));

  return (
    <button
      type="button"
      style={{ animationDelay: `${delay}ms` }}
      className="agent-pop group flex w-full items-center gap-3 rounded-[10px] bg-white px-2.5 py-2 text-left shadow-sm ring-1 ring-[var(--leash-border)] transition-transform hover:-translate-y-0.5 hover:ring-[var(--leash-blue)]"
      onClick={() => {
        select({ type: "agent", id: agent.id, name: agent.name });
        setMapView({ level: "dept", deptId: agent.deptId as DeptId });
        openProtectModal(agent.id, agent.protected ? "settings" : "protect");
      }}
    >
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold text-[var(--leash-navy)] group-hover:text-[var(--leash-blue)]">
          {agent.name}
        </div>
        <div className="mt-0.5 flex items-center gap-1.5">
          <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium ${PLATFORM_TINT[agent.platform]}`}>
            {PLATFORM_LABEL[agent.platform]}
          </span>
          <span
            className={`text-[10px] font-bold ${agent.protected ? "text-[var(--leash-ok)]" : "text-[var(--leash-muted)]"}`}
          >
            {agent.protected ? "PROTECTED" : "OPEN"}
          </span>
        </div>
      </div>
      <div className="w-20 shrink-0">
        <div className="mb-0.5 text-right font-mono text-[10px] text-[var(--leash-muted)]">
          {money(Math.round(agent.spent))}
        </div>
        <div className="h-1 overflow-hidden rounded-full bg-[var(--leash-canvas)]">
          <div
            className="h-full rounded-full"
            style={{
              width: `${pct}%`,
              background: agent.protected ? "var(--leash-blue)" : "#94a3b8",
            }}
          />
        </div>
      </div>
    </button>
  );
}
