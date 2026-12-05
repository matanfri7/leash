"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { Agent, Mandate, PaymentRequest } from "@/lib/types";
import { money, StatusBadge, timeOf, TrustBar } from "./ui";
import { useBo } from "@/components/shell/BoContext";
import {
  AGENT_PLATFORMS,
  CHANNEL_LABEL,
  DEPT_CHANNELS,
  PLATFORM_LABEL,
  demoPurchasesForBeId,
  type AgentPlatform,
  type ChannelKind,
  type FleetAgent,
  type ProtectionHardness,
  type Purchase,
} from "@/lib/demo/fleet";
import { ChannelLogo } from "@/components/brand/ChannelLogos";
import { ServiceLogo } from "@/components/brand/ServiceLogos";

interface Detail {
  agent: Agent;
  mandates: Mandate[];
  requests: PaymentRequest[];
  fleet?: FleetAgent;
}

function purchaseToRequest(p: Purchase, agentId: string): PaymentRequest {
  const decision =
    p.status === "approved" ? "approve" : p.status === "held" ? "review" : "decline";
  const status =
    p.status === "approved"
      ? "approved"
      : p.status === "held"
        ? "pending_review"
        : "declined";
  return {
    _id: p.id,
    agentId,
    mandateId: "demo-mandate",
    merchant: { name: p.merchant, domain: p.merchant, category: "software" },
    amount: p.amount,
    currency: "USD",
    items: [{ description: p.merchant, qty: 1, unitPrice: p.amount }],
    justification: "Demo purchase from fleet registry",
    context: { visitedPages: [], reasoningTrace: "" },
    risk: {
      score: p.status === "declined" ? 85 : p.status === "held" ? 55 : 12,
      decision,
      signals: [],
      freeze: false,
    },
    status,
    createdAt: new Date(p.at),
  };
}

function fleetToDetail(fleet: FleetAgent, purchases: Purchase[]): Detail {
  const end = new Date();
  end.setDate(end.getDate() + (fleet.settings.periodDays || 30));
  const agent: Agent = {
    _id: fleet.id,
    name: fleet.name,
    purpose: `${PLATFORM_LABEL[fleet.platform]} agent · ${CHANNEL_LABEL[fleet.channel]} · ${fleet.deptId}`,
    status: fleet.status === "frozen" ? "frozen" : "active",
    policy: {
      perTxLimit: fleet.settings.requireReviewAbove,
      dailyLimit: fleet.settings.dailyCap,
      blockedCategories: [],
      blockedDomains: [],
    },
    trust: fleet.protected ? 72 : 48,
    history: [],
  };
  const mandate: Mandate = {
    _id: `m-${fleet.id}`,
    agentId: fleet.id,
    task: `Protect ${fleet.name} spend on ${CHANNEL_LABEL[fleet.channel]}`,
    budget: fleet.budget,
    allowedCategories: ["software", "ads", "travel", "saas"],
    spent: Math.round(fleet.spent),
    expiresAt: end,
    createdBy: "leash-demo",
  };
  const rows = purchases
    .filter((p) => p.agentId === fleet.id)
    .sort((a, b) => b.at - a.at);
  const viaBe = rows.length ? rows : demoPurchasesForBeId(fleet.beId ?? fleet.id, purchases);
  return {
    agent,
    mandates: [mandate],
    requests: viaBe.map((p) => purchaseToRequest(p, fleet.id)),
    fleet,
  };
}

export default function AgentDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { purchases, agents, openProtectModal, updateAgent, deleteAgent } = useBo();
  const [apiData, setApiData] = useState<Detail | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const fleet = useMemo(
    () => agents.find((a) => a.id === id || a.beId === id),
    [agents, id],
  );

  const localData = useMemo(
    () => (fleet ? fleetToDetail(fleet, purchases) : null),
    [fleet, purchases],
  );

  useEffect(() => {
    let stop = false;
    async function load() {
      try {
        const res = await fetch(`/api/agents/${id}`, { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
        if (!stop) {
          setApiData(json);
          setApiError(null);
        }
      } catch (e) {
        if (!stop) {
          setApiError(e instanceof Error ? e.message : String(e));
          setApiData(null);
        }
      }
    }
    load();
    const t = setInterval(load, 4000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [id]);

  // Prefer live fleet BO data when API misses (most demo agents)
  const data = localData ?? apiData;
  if (!data) {
    if (apiError) {
      return (
        <div className="p-8">
          <p className="text-rose-600">Agent not found for id “{id}”.</p>
          <Link href="/" className="mt-3 inline-block text-sm font-medium text-[var(--leash-blue)]">
            ← Home
          </Link>
        </div>
      );
    }
    return <p className="p-8 text-[var(--leash-muted)]">Loading…</p>;
  }

  const { agent, mandates } = data;
  const requests =
    (localData?.requests?.length ? localData.requests : null) ??
    (apiData?.requests?.length ? apiData.requests : null) ??
    data.requests ??
    [];
  const frozen = agent.status === "frozen";
  const fa = data.fleet ?? fleet;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 p-6 pb-28">
      <Link href="/" className="text-sm font-medium text-[var(--leash-blue)] hover:underline">
        ← Home
      </Link>
      <header
        className={`rounded-[12px] bg-white p-5 shadow-sm ring-1 ${
          frozen ? "ring-rose-300" : "ring-[var(--leash-border)]"
        }`}
      >
        <div className="flex flex-wrap items-center gap-3">
          {fa && <ChannelLogo kind={fa.channel} size={40} />}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold text-[var(--leash-navy)]">{agent.name}</h1>
              <span
                className={`rounded-[9px] px-2 py-0.5 text-[11px] font-bold ${
                  frozen ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-800"
                }`}
              >
                {frozen ? "FROZEN" : fa?.protected ? "PROTECTED" : "ACTIVE"}
              </span>
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-[var(--leash-muted)]">
              {fa && <ServiceLogo kind={fa.platform} size={14} />}
              {agent.purpose}
            </p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
          <div className="max-w-xs flex-1">
            <TrustBar trust={agent.trust} />
          </div>
          {fa && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => openProtectModal(fa.id, fa.protected ? "settings" : "protect")}
                className="rounded-[10px] bg-[var(--leash-navy)] px-3 py-2 text-xs font-bold text-white"
              >
                {fa.protected ? "Edit protection" : "Turn on Protect"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="rounded-[10px] px-3 py-2 text-xs font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50"
              >
                Delete agent
              </button>
            </div>
          )}
        </div>
      </header>

      {fa && <FleetEditor agent={fa} onSave={(patch) => updateAgent(fa.id, patch)} />}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-[var(--leash-navy)]">Budget</h2>
        {mandates.map((m) => (
          <div
            key={m._id}
            className="rounded-[12px] bg-white p-4 shadow-sm ring-1 ring-[var(--leash-border)]"
          >
            <div className="text-sm font-medium text-[var(--leash-navy)]">{m.task}</div>
            <div className="mt-2 flex justify-between font-mono text-sm">
              <span>{money(m.spent)}</span>
              <span className="text-[var(--leash-muted)]">{money(m.budget)}</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--leash-canvas)]">
              <div
                className="h-full rounded-full bg-[var(--leash-blue)]"
                style={{ width: `${Math.min(100, (m.spent / Math.max(1, m.budget)) * 100)}%` }}
              />
            </div>
          </div>
        ))}
      </section>

      {confirmDelete && fa && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgba(20,38,83,0.45)] p-4">
          <div role="dialog" aria-modal className="w-full max-w-md rounded-[16px] bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-[var(--leash-navy)]">Delete {fa.name}?</h2>
            <p className="mt-2 text-sm text-[var(--leash-muted)]">
              Removes this agent from the fleet map, Live activity, and Needs you. Purchases tied to them
              are cleared from the demo store.
            </p>
            <div className="mt-6 flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="flex-1 rounded-[12px] border border-[var(--leash-border)] py-2.5 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  deleteAgent(fa.id);
                  setConfirmDelete(false);
                  router.push("/");
                }}
                className="flex-1 rounded-[12px] bg-rose-600 py-2.5 text-sm font-semibold text-white"
              >
                Yes, delete
              </button>
            </div>
          </div>
        </div>
      )}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-[var(--leash-navy)]">
          Expenditures ({requests.length})
        </h2>
        <ul className="space-y-2">
          {requests.length === 0 && (
            <li className="rounded-[12px] bg-white p-4 text-sm text-[var(--leash-muted)] ring-1 ring-[var(--leash-border)]">
              No purchases yet for this agent.
            </li>
          )}
          {requests.map((r) => (
            <li
              key={r._id}
              className="flex items-center gap-3 rounded-[12px] bg-white px-4 py-3 shadow-sm ring-1 ring-[var(--leash-border)]"
            >
              <span className="font-mono text-sm font-semibold text-[var(--leash-navy)]">
                {money(r.amount)}
              </span>
              <span className="min-w-0 flex-1 truncate text-sm text-[var(--leash-muted)]">
                {r.merchant.name}
              </span>
              <StatusBadge status={r.status} />
              <span className="hidden font-mono text-[10px] text-[var(--leash-muted)] sm:inline">
                {timeOf(new Date(r.createdAt).getTime())}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function FleetEditor({
  agent,
  onSave,
}: {
  agent: FleetAgent;
  onSave: (patch: {
    name?: string;
    platform?: AgentPlatform;
    channel?: ChannelKind;
    budget?: number;
    dailyCap?: number;
    periodDays?: number;
    flagThresholdPct?: number;
    requireReviewAbove?: number;
    hardness?: ProtectionHardness;
    protected?: boolean;
  }) => void;
}) {
  const [name, setName] = useState(agent.name);
  const [platform, setPlatform] = useState(agent.platform);
  const [channel, setChannel] = useState(agent.channel);
  const [budget, setBudget] = useState(agent.budget);
  const [dailyCap, setDailyCap] = useState(agent.settings.dailyCap);
  const [periodDays, setPeriodDays] = useState(agent.settings.periodDays);
  const [flagThresholdPct, setFlagThresholdPct] = useState(agent.settings.flagThresholdPct);
  const [requireReviewAbove, setRequireReviewAbove] = useState(agent.settings.requireReviewAbove);
  const [hardness, setHardness] = useState(agent.settings.hardness);
  const [prot, setProt] = useState(agent.protected);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setName(agent.name);
    setPlatform(agent.platform);
    setChannel(agent.channel);
    setBudget(agent.budget);
    setDailyCap(agent.settings.dailyCap);
    setPeriodDays(agent.settings.periodDays);
    setFlagThresholdPct(agent.settings.flagThresholdPct);
    setRequireReviewAbove(agent.settings.requireReviewAbove);
    setHardness(agent.settings.hardness);
    setProt(agent.protected);
  }, [agent]);

  const channels = DEPT_CHANNELS[agent.deptId];

  return (
    <section className="rounded-[12px] bg-white p-5 shadow-sm ring-1 ring-[var(--leash-border)]">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-[var(--leash-navy)]">Edit agent</h2>
        {saved && <span className="text-xs font-medium text-[var(--leash-ok)]">Saved</span>}
      </div>
      <label className="mt-3 block text-xs font-semibold text-[var(--leash-navy)]">
        Name
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="mt-1 w-full rounded-[9px] border border-[var(--leash-border)] px-3 py-2 text-sm font-normal"
        />
      </label>
      <div className="mt-3">
        <div className="text-xs font-semibold text-[var(--leash-navy)]">AI platform</div>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {AGENT_PLATFORMS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPlatform(p)}
              className={`inline-flex items-center gap-1 rounded-[8px] px-2 py-1 text-[11px] font-semibold ring-1 ${
                platform === p
                  ? "bg-[var(--leash-blue-soft)] ring-[var(--leash-blue)]"
                  : "ring-[var(--leash-border)]"
              }`}
            >
              <ServiceLogo kind={p} size={14} />
              {PLATFORM_LABEL[p]}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-3">
        <div className="text-xs font-semibold text-[var(--leash-navy)]">Channel / lane</div>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {channels.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setChannel(c)}
              className={`inline-flex items-center gap-1 rounded-[8px] px-2 py-1 text-[11px] font-semibold ring-1 ${
                channel === c
                  ? "bg-[var(--leash-blue-soft)] ring-[var(--leash-blue)]"
                  : "ring-[var(--leash-border)]"
              }`}
            >
              <ChannelLogo kind={c} size={14} />
              {CHANNEL_LABEL[c]}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <Num label="Budget ($)" value={budget} onChange={setBudget} />
        <Num label="Daily cap ($)" value={dailyCap} onChange={setDailyCap} />
        <Num label="Period (days)" value={periodDays} onChange={setPeriodDays} />
        <Num label="Flag threshold (%)" value={flagThresholdPct} onChange={setFlagThresholdPct} />
        <Num label="Review above ($)" value={requireReviewAbove} onChange={setRequireReviewAbove} />
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {(["watch", "guard", "lock"] as ProtectionHardness[]).map((h) => (
          <button
            key={h}
            type="button"
            onClick={() => setHardness(h)}
            className={`rounded-[8px] px-2.5 py-1 text-[11px] font-semibold capitalize ring-1 ${
              hardness === h
                ? "bg-[var(--leash-navy)] text-white ring-[var(--leash-navy)]"
                : "ring-[var(--leash-border)]"
            }`}
          >
            {h}
          </button>
        ))}
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm text-[var(--leash-navy)]">
        <input type="checkbox" checked={prot} onChange={(e) => setProt(e.target.checked)} />
        Protected
      </label>
      <button
        type="button"
        className="mt-4 rounded-[10px] bg-[var(--leash-blue)] px-4 py-2 text-xs font-bold text-white"
        onClick={() => {
          onSave({
            name,
            platform,
            channel,
            budget,
            dailyCap,
            periodDays,
            flagThresholdPct,
            requireReviewAbove,
            hardness,
            protected: prot,
          });
          setSaved(true);
          setTimeout(() => setSaved(false), 1500);
        }}
      >
        Save changes
      </button>
    </section>
  );
}

function Num({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <label className="block text-xs font-semibold text-[var(--leash-navy)]">
      {label}
      <input
        type="number"
        value={value}
        onChange={(e) => onChange(Number(e.target.value) || 0)}
        className="mt-1 w-full rounded-[9px] border border-[var(--leash-border)] px-3 py-2 text-sm font-normal"
      />
    </label>
  );
}
