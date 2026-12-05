"use client";

import { useEffect, useMemo, useState } from "react";
import { ChannelLogo } from "@/components/brand/ChannelLogos";
import { ServiceLogo } from "@/components/brand/ServiceLogos";
import { useBo } from "@/components/shell/BoContext";
import {
  AGENT_PLATFORMS,
  CHANNEL_LABEL,
  DEPTS,
  DEPT_CHANNELS,
  DEPT_DEFAULT_CHANNEL,
  PLATFORM_LABEL,
  type AgentPlatform,
  type ChannelKind,
  type DeptId,
  type ProtectionHardness,
} from "@/lib/demo/fleet";

type Props = {
  deptId: DeptId;
  open: boolean;
  onClose: () => void;
};

const HARDNESS: { id: ProtectionHardness; label: string; blurb: string }[] = [
  { id: "watch", label: "Watch", blurb: "Log everything; block only critical flags" },
  { id: "guard", label: "Guard", blurb: "Hold above threshold; freeze on critical" },
  { id: "lock", label: "Lock", blurb: "Every payment needs human approve" },
];

export default function AddAgentModal({ deptId: initialDept, open, onClose }: Props) {
  const { addAgent, connectors, openConnect } = useBo();
  const [name, setName] = useState("");
  const [deptId, setDeptId] = useState<DeptId>(initialDept);
  const [platform, setPlatform] = useState<AgentPlatform>("claude");
  const [channel, setChannel] = useState<ChannelKind>(DEPT_DEFAULT_CHANNEL[initialDept]);
  const [budget, setBudget] = useState(4000);
  const [dailyCap, setDailyCap] = useState(800);
  const [periodDays, setPeriodDays] = useState(30);
  const [flagThresholdPct, setFlagThresholdPct] = useState(75);
  const [requireReviewAbove, setRequireReviewAbove] = useState(400);
  const [hardness, setHardness] = useState<ProtectionHardness>("guard");
  const [enableProtect, setEnableProtect] = useState(true);

  useEffect(() => {
    if (!open) return;
    setDeptId(initialDept);
    setChannel(DEPT_DEFAULT_CHANNEL[initialDept]);
    setName("");
    setBudget(4000);
    setDailyCap(800);
    setPeriodDays(30);
    setFlagThresholdPct(75);
    setRequireReviewAbove(400);
    setHardness("guard");
    setEnableProtect(true);
  }, [open, initialDept]);

  useEffect(() => {
    const allowed = DEPT_CHANNELS[deptId];
    if (!allowed.includes(channel)) setChannel(DEPT_DEFAULT_CHANNEL[deptId]);
  }, [deptId, channel]);

  const connected = useMemo(() => {
    const map = new Map(connectors.map((c) => [c.id, c.status === "connected"]));
    return AGENT_PLATFORMS.map((p) => ({
      id: p,
      label: PLATFORM_LABEL[p],
      ok: map.get(p) === true,
    }));
  }, [connectors]);

  const channels = DEPT_CHANNELS[deptId];
  const selectedOk = connected.find((c) => c.id === platform)?.ok;

  if (!open) return null;

  function submit() {
    if (!selectedOk || !name.trim()) return;
    addAgent({
      name: name.trim(),
      deptId,
      platform,
      channel,
      budget,
      dailyCap,
      periodDays,
      flagThresholdPct,
      requireReviewAbove,
      hardness,
      protected: enableProtect,
    });
    onClose();
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgba(20,38,83,0.45)] p-4">
      <div
        role="dialog"
        aria-modal
        aria-label="Add agent"
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-[16px] bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-[var(--leash-navy)]">Add agent</h2>
            <p className="mt-1 text-sm text-[var(--leash-muted)]">
              Fill every field Leash needs: AI, lane, budgets, and protection.
            </p>
          </div>
          <button
            type="button"
            className="rounded-[9px] px-2 py-1 text-sm text-[var(--leash-muted)] hover:bg-[var(--leash-canvas)]"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <label className="mt-5 block text-xs font-semibold uppercase tracking-wide text-[var(--leash-muted)]">
          Name
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Muse Ads Pilot"
            className="mt-1.5 w-full rounded-[10px] border border-[var(--leash-border)] px-3 py-2.5 text-sm text-[var(--leash-navy)] outline-none focus:ring-2 focus:ring-[var(--leash-blue)]"
          />
        </label>

        <div className="mt-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-[var(--leash-muted)]">
            Department
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {DEPTS.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setDeptId(d.id)}
                className={`rounded-[9px] px-2.5 py-1.5 text-xs font-semibold ring-1 ${
                  deptId === d.id
                    ? "bg-[var(--leash-navy)] text-white ring-[var(--leash-navy)]"
                    : "bg-white text-[var(--leash-navy)] ring-[var(--leash-border)]"
                }`}
              >
                {d.name}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-[var(--leash-muted)]">
            AI platform
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {connected.map((p) => (
              <button
                key={p.id}
                type="button"
                disabled={!p.ok}
                onClick={() => setPlatform(p.id)}
                className={`flex items-center gap-2 rounded-[12px] px-3 py-2.5 text-left text-sm ring-1 transition ${
                  platform === p.id && p.ok
                    ? "bg-[var(--leash-blue-soft)] ring-[var(--leash-blue)]"
                    : p.ok
                      ? "bg-white ring-[var(--leash-border)] hover:ring-[var(--leash-blue)]"
                      : "cursor-not-allowed bg-[var(--leash-canvas)] opacity-60 ring-[var(--leash-border)]"
                }`}
              >
                <ServiceLogo kind={p.id} size={28} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-[var(--leash-navy)]">{p.label}</span>
                  <span className="block text-[10px] text-[var(--leash-muted)]">
                    {p.ok ? "Connected" : "Not connected"}
                  </span>
                </span>
              </button>
            ))}
          </div>
          {!selectedOk && (
            <button
              type="button"
              className="mt-2 text-xs font-semibold text-[var(--leash-blue)] hover:underline"
              onClick={() => {
                const c = connectors.find((x) => x.id === platform);
                if (c) openConnect(c);
              }}
            >
              Connect {PLATFORM_LABEL[platform]} in Connections first
            </button>
          )}
        </div>

        <div className="mt-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-[var(--leash-muted)]">
            Channel / lane
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {channels.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setChannel(c)}
                className={`inline-flex items-center gap-1.5 rounded-[9px] px-2.5 py-1.5 text-xs font-semibold ring-1 ${
                  channel === c
                    ? "bg-[var(--leash-blue-soft)] text-[var(--leash-navy)] ring-[var(--leash-blue)]"
                    : "bg-white text-[var(--leash-navy)] ring-[var(--leash-border)]"
                }`}
              >
                <ChannelLogo kind={c} size={16} />
                {CHANNEL_LABEL[c]}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <NumField label="Budget ($)" value={budget} onChange={setBudget} />
          <NumField label="Daily spend cap ($)" value={dailyCap} onChange={setDailyCap} />
          <NumField label="Period (days)" value={periodDays} onChange={setPeriodDays} />
          <NumField
            label="Flag threshold (% of budget)"
            value={flagThresholdPct}
            onChange={setFlagThresholdPct}
          />
          <NumField
            label="Hold for review above ($)"
            value={requireReviewAbove}
            onChange={setRequireReviewAbove}
          />
        </div>

        <div className="mt-4">
          <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--leash-muted)]">
            Protection mode
          </div>
          <div className="grid gap-2">
            {HARDNESS.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => setHardness(h.id)}
                className={`rounded-[12px] px-3 py-2 text-left text-sm ring-1 ${
                  hardness === h.id
                    ? "bg-[var(--leash-blue-soft)] ring-[var(--leash-blue)]"
                    : "bg-white ring-[var(--leash-border)]"
                }`}
              >
                <div className="font-semibold text-[var(--leash-navy)]">{h.label}</div>
                <div className="text-xs text-[var(--leash-muted)]">{h.blurb}</div>
              </button>
            ))}
          </div>
        </div>

        <label className="mt-4 flex cursor-pointer items-center gap-2 text-sm text-[var(--leash-navy)]">
          <input
            type="checkbox"
            checked={enableProtect}
            onChange={(e) => setEnableProtect(e.target.checked)}
            className="h-4 w-4 rounded border-[var(--leash-border)]"
          />
          Turn on Protect now
        </label>

        <div className="mt-6 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-[12px] border border-[var(--leash-border)] py-2.5 text-sm font-medium"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!selectedOk || !name.trim()}
            onClick={() => submit()}
            className="flex-1 rounded-[12px] bg-[var(--leash-navy)] py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            Create agent
          </button>
        </div>
      </div>
      <button type="button" className="absolute inset-0 -z-10" aria-label="Close" onClick={onClose} />
    </div>
  );
}

function NumField({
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
