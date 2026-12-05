"use client";

import { useEffect, useState } from "react";
import { ChannelLogo } from "@/components/brand/ChannelLogos";
import { useBo } from "@/components/shell/BoContext";
import {
  CHANNEL_LABEL,
  deptById,
  type ProtectionHardness,
  type ProtectionSettings,
  type ChannelKind,
} from "@/lib/demo/fleet";
import { money } from "@/components/ui";

const HARDNESS: { id: ProtectionHardness; label: string; blurb: string }[] = [
  { id: "watch", label: "Watch", blurb: "Log everything; block only critical flags" },
  { id: "guard", label: "Guard", blurb: "Hold above threshold; freeze on critical" },
  { id: "lock", label: "Lock", blurb: "Every payment needs human approve" },
];

function daysFromEnd(endDate: string) {
  const end = new Date(endDate + "T00:00:00Z");
  const start = new Date("2026-03-31T00:00:00Z");
  return Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000));
}

function endFromDays(days: number) {
  const d = new Date(Date.UTC(2026, 2, 31));
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export default function ProtectModal() {
  const { agents, protectModal, closeProtectModal, confirmProtectChange, updateAgentProtection } = useBo();
  if (!protectModal) return null;

  const agent = agents.find((a) => a.id === protectModal.agentId);
  if (!agent) return null;

  const dept = deptById(agent.deptId);
  const editing = protectModal.intent === "settings" || protectModal.intent === "protect";
  const unprotecting = protectModal.intent === "unprotect";

  if (editing) {
    return (
      <SettingsEditor
        title={protectModal.intent === "protect" ? "Protect agent" : "Protection settings"}
        confirmLabel={protectModal.intent === "protect" ? "Protect with these rules" : "Save settings"}
        agentName={agent.name}
        channel={agent.channel}
        deptName={dept.name}
        spent={agent.spent}
        settings={{ ...agent.settings, budget: agent.settings.budget || agent.budget }}
        flags={agent.recentFlags}
        showFlags={protectModal.intent === "protect"}
        onClose={closeProtectModal}
        onSave={(s, enableProtect) => {
          updateAgentProtection(agent.id, s, enableProtect);
        }}
        enableProtect={protectModal.intent === "protect"}
      />
    );
  }

  // unprotect confirm
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgba(20,38,83,0.4)] p-4">
      <div
        role="dialog"
        aria-modal
        className="w-full max-w-md rounded-[16px] bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <ChannelLogo kind={agent.channel} size={40} />
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-[var(--leash-navy)]">Remove protection?</h2>
            <p className="mt-1 text-sm text-[var(--leash-muted)]">
              {agent.name} · {dept.name} · {CHANNEL_LABEL[agent.channel]}
            </p>
          </div>
          <button type="button" className="rounded-[9px] px-2 py-1 text-sm text-[var(--leash-muted)]" onClick={closeProtectModal}>
            ✕
          </button>
        </div>
        <p className="mt-4 rounded-[12px] bg-rose-50 px-3 py-2 text-sm text-rose-800 ring-1 ring-rose-200">
          Without protection, this agent <strong>cannot spend</strong> through Leash — and you lose live flags on{" "}
          {money(agent.spent)} / {money(agent.budget)}.
        </p>
        {agent.recentFlags.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {agent.recentFlags.map((f) => (
              <li key={f.id} className="rounded-[9px] bg-[var(--leash-canvas)] px-2.5 py-1.5 text-xs">
                <span className="font-medium">{f.at}</span> — {f.label}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-6 flex gap-2">
          <button
            type="button"
            onClick={closeProtectModal}
            className="flex-1 rounded-[12px] border border-[var(--leash-border)] py-2.5 text-sm font-medium"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => confirmProtectChange(agent.id, false)}
            className="flex-1 rounded-[12px] bg-rose-600 py-2.5 text-sm font-semibold text-white"
          >
            Unprotect
          </button>
        </div>
      </div>
      {!unprotecting ? null : (
        <button type="button" className="absolute inset-0 -z-10" aria-label="Close" onClick={closeProtectModal} />
      )}
    </div>
  );
}

function SettingsEditor({
  title,
  confirmLabel,
  agentName,
  channel,
  deptName,
  spent,
  settings,
  flags,
  showFlags,
  onClose,
  onSave,
  enableProtect,
}: {
  title: string;
  confirmLabel: string;
  agentName: string;
  channel: ChannelKind;
  deptName: string;
  spent: number;
  settings: ProtectionSettings;
  flags: { id: string; at: string; label: string; severity: string }[];
  showFlags: boolean;
  onClose: () => void;
  onSave: (s: ProtectionSettings, enableProtect: boolean) => void;
  enableProtect: boolean;
}) {
  const [draft, setDraft] = useState<ProtectionSettings>(settings);

  useEffect(() => setDraft(settings), [settings]);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgba(20,38,83,0.4)] p-4">
      <div
        role="dialog"
        aria-modal
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[16px] bg-white p-6 shadow-xl"
      >
        <div className="flex items-start gap-3">
          <ChannelLogo kind={channel} size={40} />
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-[var(--leash-navy)]">{title}</h2>
            <p className="mt-1 text-sm text-[var(--leash-muted)]">
              {agentName} · {deptName} · spent {money(spent)}
            </p>
          </div>
          <button type="button" className="rounded-[9px] px-2 py-1 text-sm text-[var(--leash-muted)]" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <Field
            label="Budget ($)"
            type="number"
            value={draft.budget}
            onChange={(v) => setDraft({ ...draft, budget: v })}
          />
          <Field
            label="Daily spend cap ($)"
            type="number"
            value={draft.dailyCap}
            onChange={(v) => setDraft({ ...draft, dailyCap: v })}
          />
          <Field
            label="Period (days)"
            type="number"
            value={draft.periodDays}
            onChange={(v) =>
              setDraft({
                ...draft,
                periodDays: v,
                endDate: endFromDays(Math.max(1, v)),
              })
            }
          />
          <label className="block text-xs font-semibold text-[var(--leash-navy)]">
            End date
            <input
              type="date"
              value={draft.endDate}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  endDate: e.target.value,
                  periodDays: daysFromEnd(e.target.value),
                })
              }
              className="mt-1 w-full rounded-[9px] border border-[var(--leash-border)] px-3 py-2 text-sm font-normal"
            />
          </label>
          <Field
            label="Flag threshold (% of budget)"
            type="number"
            value={draft.flagThresholdPct}
            onChange={(v) => setDraft({ ...draft, flagThresholdPct: v })}
          />
          <Field
            label="Hold for review above ($)"
            type="number"
            value={draft.requireReviewAbove}
            onChange={(v) => setDraft({ ...draft, requireReviewAbove: v })}
          />
        </div>

        <div className="mt-4">
          <div className="mb-1.5 text-xs font-semibold text-[var(--leash-navy)]">Hardness</div>
          <div className="grid gap-2">
            {HARDNESS.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => setDraft({ ...draft, hardness: h.id })}
                className={`rounded-[12px] px-3 py-2 text-left text-sm ring-1 ${
                  draft.hardness === h.id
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

        {showFlags && flags.length > 0 && (
          <div className="mt-4">
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--leash-muted)]">
              Recent flags
            </div>
            <ul className="space-y-1.5">
              {flags.map((f) => (
                <li key={f.id} className="rounded-[9px] bg-amber-50 px-2.5 py-1.5 text-xs text-amber-950">
                  {f.at} — {f.label}
                </li>
              ))}
            </ul>
          </div>
        )}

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
            onClick={() => onSave(draft, enableProtect)}
            className="flex-1 rounded-[12px] bg-[var(--leash-navy)] py-2.5 text-sm font-semibold text-white hover:bg-[var(--leash-blue)]"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({
  label,
  type,
  value,
  onChange,
}: {
  label: string;
  type: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block text-xs font-semibold text-[var(--leash-navy)]">
      {label}
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(Number(e.target.value) || 0)}
        className="mt-1 w-full rounded-[9px] border border-[var(--leash-border)] px-3 py-2 text-sm font-normal"
      />
    </label>
  );
}
