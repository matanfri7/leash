"use client";

import { useMemo, useState } from "react";
import { money, useAction, useClientReady } from "./ui";
import EnginePanel from "./EnginePanel";
import FleetAgentCard from "@/components/fleet/FleetAgentCard";
import AddAgentModal from "@/components/shell/AddAgentModal";
import { useBo } from "@/components/shell/BoContext";
import {
  DEPTS,
  INITIAL_AGENTS,
  PLATFORM_LABEL,
  SEED_PURCHASES,
  type AgentPlatform,
  type DeptId,
  type FleetAgent,
  type Purchase,
} from "@/lib/demo/fleet";

type GroupBy = "dept" | "platform";

type ConfirmDecide = {
  id: string;
  intent: "approved" | "declined";
  amount: number;
  merchant: string;
  agentName: string;
};

export default function Dashboard() {
  const {
    agents: liveFleet,
    purchases: livePurchases,
    openProtectModal,
    resolvePurchase,
    resolveHeld,
    select,
    setMapView,
    spendToday,
  } = useBo();
  const ready = useClientReady();
  const fleet = ready ? liveFleet : INITIAL_AGENTS;
  const purchases = ready ? livePurchases : SEED_PURCHASES;
  const todaySpend = ready ? spendToday : 0;
  const [groupBy, setGroupBy] = useState<GroupBy>("dept");
  const [openDept, setOpenDept] = useState<string | null>("marketing");
  const [decideConfirm, setDecideConfirm] = useState<ConfirmDecide | null>(null);
  const [addDeptId, setAddDeptId] = useState<DeptId | null>(null);
  const action = useAction();

  /** Needs you: payment holds + turn-on Protect, plain English only */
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
          line: string;
          live?: Purchase["live"];
        }
      | {
          kind: "blocked";
          id: string;
          priority: number;
          agent?: FleetAgent;
          amount: number;
          merchant: string;
          at: number;
          line: string;
          live: NonNullable<Purchase["live"]>;
        }
      | {
          kind: "protect";
          id: string;
          priority: number;
          agent: FleetAgent;
          line: string;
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
        const over = Math.max(overBudget, overReview);
        const critical =
          p.amount >= 500 ||
          over > 0 ||
          /lookalike|\.ru|giftcard/i.test(p.merchant) ||
          !!agent?.recentFlags.some((f) => f.severity === "critical");
        const who = agent?.name ?? "An agent";
        const line =
          over > 0
            ? `${who} wants to spend ${money(p.amount)} at ${p.merchant}, ${money(over)} over their limit.`
            : `${who} wants to spend ${money(p.amount)} at ${p.merchant}. Waiting on you.`;
        if (p.live) {
          return {
            kind: "held" as const,
            id: p.id,
            // Real engine holds go first, red before yellow
            priority: p.live.color === "red" ? -2 : -1,
            agent,
            amount: p.amount,
            merchant: p.merchant,
            at: p.at,
            line: `${who} wants to spend ${money(p.amount)} at ${p.merchant}. Leash held it for you.`,
            live: p.live,
          };
        }
        return {
          kind: "held" as const,
          id: p.id,
          priority: critical ? 0 : p.amount >= 250 ? 1 : 2,
          agent,
          amount: p.amount,
          merchant: p.merchant,
          at: p.at,
          line,
        };
      });

    // Engine blocks (Protect / Enforce on): nothing to decide, but worth seeing
    const blockedItems: Item[] = purchases
      .filter((p) => p.live?.beStatus === "blocked")
      .sort((a, b) => b.at - a.at)
      .slice(0, 3)
      .map((p) => {
        const agent = fleet.find((a) => a.id === p.agentId);
        return {
          kind: "blocked" as const,
          id: p.id,
          priority: -3,
          agent,
          amount: p.amount,
          merchant: p.merchant,
          at: p.at,
          line: `Leash blocked ${agent?.name ?? "an agent"} from paying ${money(p.amount)} to ${p.merchant}.`,
          live: p.live!,
        };
      });

    const signalItems: Item[] = fleet.flatMap((a) =>
      a.recentFlags
        .filter((f) => f.severity === "critical" || f.severity === "warn")
        .map((f) => {
          const critical = f.severity === "critical";
          const line = a.protected
            ? `${a.name} is spending in a risky way. Check Protect.`
            : `${a.name} can spend freely. Turn on Protect.`;
          return {
            kind: "protect" as const,
            id: `${a.id}-${f.id}`,
            priority: a.protected ? (critical ? 2 : 4) : critical ? 1 : 3,
            agent: a,
            line,
            at: f.at,
          };
        }),
    );

    // One Protect card per agent max (prefer unprotected / higher priority)
    const seenAgent = new Set<string>();
    const uniqueProtect = signalItems
      .sort((a, b) => a.priority - b.priority)
      .filter((s) => {
        if (s.kind !== "protect") return true;
        if (seenAgent.has(s.agent.id)) return false;
        seenAgent.add(s.agent.id);
        return true;
      });

    return [...blockedItems, ...heldItems, ...uniqueProtect]
      .sort((a, b) => a.priority - b.priority || (b.kind !== "protect" && a.kind !== "protect" ? b.at - a.at : 0))
      .slice(0, 10);
  }, [purchases, fleet]);

  const protectedN = fleet.filter((a) => a.protected).length;
  const heldN = attention.filter((a) => a.kind === "held").length;

  const groups = useMemo(() => {
    if (groupBy === "platform") {
      return (["claude", "chatgpt", "grok", "muse"] as AgentPlatform[]).map((id) => ({
        id,
        name: PLATFORM_LABEL[id],
        color:
          id === "claude"
            ? "#8B5E3C"
            : id === "chatgpt"
              ? "#0f9f6e"
              : id === "muse"
                ? "#0866FF"
                : "#6d28d9",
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
            <div className="font-mono text-sm font-bold text-[var(--leash-navy)]">{money(Math.round(todaySpend))}</div>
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

      <EnginePanel />

      {/* Two columns: Needs you | Agents */}
      <div className="grid min-h-0 flex-1 gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
        <section className="flex min-h-0 flex-col gap-3">
          <h2 className="text-sm font-semibold text-[var(--leash-navy)]">
            Needs you
            {attention.length > 0 ? (
              <span className="ml-1.5 font-mono text-[var(--leash-warn)]">{attention.length}</span>
            ) : null}
          </h2>

          {!attention.length ? (
            <div className="rounded-[14px] border border-dashed border-[var(--leash-border)] bg-white px-4 py-3 text-sm text-[var(--leash-muted)]">
              Clear
            </div>
          ) : (
            <div className="max-h-[72vh] space-y-2 overflow-y-auto pr-1">
              {attention.map((item) => {
                if (item.kind === "blocked") {
                  return (
                    <article
                      key={item.id}
                      className="rounded-[14px] bg-white px-3.5 py-3 ring-1 ring-rose-200"
                    >
                      <p className="text-[10px] font-bold uppercase tracking-wide text-rose-700">Blocked</p>
                      <p className="mt-1 text-sm font-semibold leading-snug text-[var(--leash-navy)]">
                        {item.agent?.name ?? "Agent"} · {money(item.amount)} · {item.merchant}
                      </p>
                    </article>
                  );
                }
                if (item.kind === "held") {
                  return (
                    <article
                      key={item.id}
                      className="rounded-[14px] bg-white px-3.5 py-3 ring-1 ring-amber-200/80"
                    >
                      <p className="text-[10px] font-bold uppercase tracking-wide text-amber-900">Hold</p>
                      <p className="mt-1 text-sm font-semibold leading-snug text-[var(--leash-navy)]">
                        {item.agent?.name ?? "Agent"} · {money(item.amount)} · {item.merchant}
                      </p>
                      <div className="mt-2.5 flex items-center gap-3">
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
                          className="rounded-[10px] bg-[var(--leash-navy)] px-3.5 py-1.5 text-xs font-bold text-white"
                        >
                          Approve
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
                          className="text-xs font-semibold text-rose-700 hover:underline"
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
                    className="flex items-center justify-between gap-3 rounded-[14px] bg-white px-3.5 py-3 ring-1 ring-[var(--leash-border)]"
                  >
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-[var(--leash-blue)]">
                        {item.agent.protected ? "Check Protect" : "Turn on Protect"}
                      </p>
                      <p className="mt-0.5 truncate text-sm font-semibold text-[var(--leash-navy)]">
                        {item.agent.name}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        openProtectModal(item.agent.id, item.agent.protected ? "settings" : "protect")
                      }
                      className="shrink-0 rounded-[10px] bg-[var(--leash-blue)] px-3 py-1.5 text-xs font-bold text-white"
                    >
                      Protect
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
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAddDeptId((openDept as DeptId) || "marketing")}
                className="grid h-8 w-8 place-items-center rounded-full bg-[var(--leash-navy)] text-base font-bold leading-none text-white"
                aria-label="Add agent"
                title="Add agent"
              >
                +
              </button>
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
          </div>

          {addDeptId && (
            <AddAgentModal deptId={addDeptId} open onClose={() => setAddDeptId(null)} />
          )}

          <div className="max-h-[70vh] space-y-2 overflow-y-auto pr-1">
            {groups.map((g) => {
              if (!g.agents.length) return null;
              const open = openDept === g.id;
              const spent = g.agents.reduce((s, a) => s + a.spent, 0);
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
                        <FleetAgentCard
                          key={a.id}
                          agent={a}
                          size="list"
                          style={{ animationDelay: `${i * 30}ms` }}
                          onSelect={() => {
                            select({ type: "agent", id: a.id, name: a.name });
                            setMapView({ level: "dept", deptId: a.deptId as DeptId });
                          }}
                          onProtect={() =>
                            openProtectModal(a.id, a.protected ? "settings" : "protect")
                          }
                        />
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
