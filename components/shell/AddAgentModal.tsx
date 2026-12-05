"use client";

import { useMemo, useState } from "react";
import { ServiceLogo } from "@/components/brand/ServiceLogos";
import { useBo } from "@/components/shell/BoContext";
import {
  AGENT_PLATFORMS,
  PLATFORM_LABEL,
  deptById,
  type AgentPlatform,
  type DeptId,
} from "@/lib/demo/fleet";

type Props = {
  deptId: DeptId;
  open: boolean;
  onClose: () => void;
};

export default function AddAgentModal({ deptId, open, onClose }: Props) {
  const { addAgent, connectors, openConnect } = useBo();
  const dept = deptById(deptId);
  const [name, setName] = useState("");
  const [platform, setPlatform] = useState<AgentPlatform>("claude");

  const connected = useMemo(() => {
    const map = new Map(connectors.map((c) => [c.id, c.status === "connected"]));
    // Connector ids match platform ids for agent platforms
    return AGENT_PLATFORMS.map((p) => ({
      id: p,
      label: PLATFORM_LABEL[p],
      ok: map.get(p) === true,
    }));
  }, [connectors]);

  if (!open) return null;

  const selectedOk = connected.find((c) => c.id === platform)?.ok;

  function submit() {
    if (!selectedOk) return;
    const label = PLATFORM_LABEL[platform];
    const agent = addAgent({
      name: name.trim() || `${dept.name} ${label} agent`,
      deptId,
      platform,
    });
    setName("");
    onClose();
    return agent;
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgba(20,38,83,0.45)] p-4">
      <div
        role="dialog"
        aria-modal
        className="w-full max-w-md rounded-[16px] bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-[var(--leash-navy)]">Add agent to {dept.name}</h2>
            <p className="mt-1 text-sm text-[var(--leash-muted)]">
              Pick a connected AI. New agents start Unprotected.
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
            placeholder={`${dept.name} buyer`}
            className="mt-1.5 w-full rounded-[10px] border border-[var(--leash-border)] bg-white px-3 py-2.5 text-sm text-[var(--leash-navy)] outline-none focus:ring-2 focus:ring-[var(--leash-blue)]"
          />
        </label>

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
              Connect {PLATFORM_LABEL[platform]} in Connections →
            </button>
          )}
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
            disabled={!selectedOk}
            onClick={() => submit()}
            className="flex-1 rounded-[12px] bg-[var(--leash-navy)] py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            Add agent
          </button>
        </div>
      </div>
      <button type="button" className="absolute inset-0 -z-10" aria-label="Close" onClick={onClose} />
    </div>
  );
}
