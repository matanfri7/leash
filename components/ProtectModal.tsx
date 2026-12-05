"use client";

import { useState } from "react";
import { ChannelLogo } from "@/components/brand/ChannelLogos";
import { useBo } from "@/components/shell/BoContext";
import { CHANNEL_LABEL, deptById, type ProtectionHardness, type ProtectionSettings } from "@/lib/demo/fleet";
import { money } from "@/components/ui";

const HARDNESS: { id: ProtectionHardness; label: string; blurb: string }[] = [
  { id: "watch", label: "Watch", blurb: "Log everything; block only critical flags" },
  { id: "guard", label: "Guard", blurb: "Hold above threshold; freeze on critical" },
  { id: "lock", label: "Lock", blurb: "Every payment needs human approve" },
];

export default function ProtectModal() {
  const { agents, protectModal, closeProtectModal, confirmProtectChange, updateSettings } = useBo();
  if (!protectModal) return null;

  const agent = agents.find((a) => a.id === protectModal.agentId);
  if (!agent) return null;

  const dept = deptById(agent.deptId);

  if (protectModal.intent === "settings") {
    return (
      <SettingsEditor
        agentName={agent.name}
        channel={agent.channel}
        settings={agent.settings}
        onClose={closeProtectModal}
        onSave={(s) => updateSettings(agent.id, s)}
      />
    );
  }

  const unprotecting = protectModal.intent === "unprotect";
  const flags = agent.recentFlags;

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
            <h2 className="text-lg font-bold text-[var(--leash-navy)]">
              {unprotecting ? "Remove protection?" : "Protect this agent?"}
            </h2>
            <p className="mt-1 text-sm text-[var(--leash-muted)]">
              {agent.name} · {dept.name} · {CHANNEL_LABEL[agent.channel]}
            </p>
          </div>
          <button
            type="button"
            className="rounded-[9px] px-2 py-1 text-sm text-[var(--leash-muted)] hover:bg-[var(--leash-canvas)]"
            onClick={closeProtectModal}
          >
            ✕
          </button>
        </div>

        {unprotecting ? (
          <div className="mt-4 space-y-3">
            <p className="rounded-[12px] bg-rose-50 px-3 py-2 text-sm text-rose-800 ring-1 ring-rose-200">
              Without protection, {agent.name} can still chat via MCP but <strong>cannot spend</strong> —
              and you lose live flags on this wallet ({money(agent.spent)} / {money(agent.budget)}).
            </p>
            {flags.length > 0 && (
              <div>
                <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--leash-muted)]">
                  Recent flags
                </div>
                <ul className="space-y-1.5">
                  {flags.map((f) => (
                    <li
                      key={f.id}
                      className={`rounded-[9px] px-2.5 py-1.5 text-xs ${
                        f.severity === "critical"
                          ? "bg-rose-50 text-rose-800"
                          : f.severity === "warn"
                            ? "bg-amber-50 text-amber-900"
                            : "bg-[var(--leash-canvas)] text-[var(--leash-navy)]"
                      }`}
                    >
                      <span className="font-medium">{f.at}</span> — {f.label}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : (
          <div className="mt-4 space-y-2 text-sm text-[var(--leash-navy)]">
            <p className="rounded-[12px] bg-[var(--leash-blue-soft)] px-3 py-2 text-[var(--leash-navy)]">
              Leash will enforce a <strong>{money(agent.settings.dailyCap)}/day</strong> cap, flag at{" "}
              <strong>{agent.settings.flagThresholdPct}%</strong> of budget, and hold anything over{" "}
              <strong>{money(agent.settings.requireReviewAbove)}</strong> ({agent.settings.hardness}).
            </p>
            <p className="text-xs text-[var(--leash-muted)]">You can edit these under Budgets → Protect settings.</p>
          </div>
        )}

        <div className="mt-6 flex gap-2">
          <button
            type="button"
            onClick={closeProtectModal}
            className="flex-1 rounded-[12px] border border-[var(--leash-border)] py-2.5 text-sm font-medium text-[var(--leash-navy)]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => confirmProtectChange(agent.id, !unprotecting)}
            className={`flex-1 rounded-[12px] py-2.5 text-sm font-semibold text-white ${
              unprotecting ? "bg-rose-600 hover:bg-rose-700" : "bg-[var(--leash-navy)] hover:bg-[var(--leash-blue)]"
            }`}
          >
            {unprotecting ? "Unprotect" : "Protect"}
          </button>
        </div>
      </div>
      <button type="button" className="absolute inset-0 -z-10 cursor-default" aria-label="Close" onClick={closeProtectModal} />
    </div>
  );
}

function SettingsEditor({
  agentName,
  channel,
  settings,
  onClose,
  onSave,
}: {
  agentName: string;
  channel: FleetChannel;
  settings: ProtectionSettings;
  onClose: () => void;
  onSave: (s: ProtectionSettings) => void;
}) {
  const [draft, setDraft] = useState<ProtectionSettings>(settings);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgba(20,38,83,0.4)] p-4">
      <div role="dialog" aria-modal className="w-full max-w-md rounded-[16px] bg-white p-6 shadow-xl">
        <div className="flex items-start gap-3">
          <ChannelLogo kind={channel} size={40} />
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-[var(--leash-navy)]">Protection settings</h2>
            <p className="mt-1 text-sm text-[var(--leash-muted)]">{agentName}</p>
          </div>
          <button type="button" className="rounded-[9px] px-2 py-1 text-sm text-[var(--leash-muted)]" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <label className="block text-xs font-semibold text-[var(--leash-navy)]">
            Daily spend cap
            <input
              type="number"
              value={draft.dailyCap}
              onChange={(e) => setDraft({ ...draft, dailyCap: Number(e.target.value) || 0 })}
              className="mt-1 w-full rounded-[9px] border border-[var(--leash-border)] px-3 py-2 text-sm"
            />
          </label>
          <label className="block text-xs font-semibold text-[var(--leash-navy)]">
            Flag threshold (% of budget)
            <input
              type="number"
              min={1}
              max={100}
              value={draft.flagThresholdPct}
              onChange={(e) => setDraft({ ...draft, flagThresholdPct: Number(e.target.value) || 0 })}
              className="mt-1 w-full rounded-[9px] border border-[var(--leash-border)] px-3 py-2 text-sm"
            />
          </label>
          <label className="block text-xs font-semibold text-[var(--leash-navy)]">
            Hold for review above ($)
            <input
              type="number"
              value={draft.requireReviewAbove}
              onChange={(e) => setDraft({ ...draft, requireReviewAbove: Number(e.target.value) || 0 })}
              className="mt-1 w-full rounded-[9px] border border-[var(--leash-border)] px-3 py-2 text-sm"
            />
          </label>
          <div>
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
        </div>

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
            onClick={() => onSave(draft)}
            className="flex-1 rounded-[12px] bg-[var(--leash-navy)] py-2.5 text-sm font-semibold text-white"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}

type FleetChannel = import("@/lib/demo/fleet").ChannelKind;
