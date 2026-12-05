"use client";

import { useState } from "react";
import { ServiceLogo } from "@/components/brand/ServiceLogos";
import { useBo } from "@/components/shell/BoContext";
import type { UserConnector } from "@/lib/demo/fleet";

export default function ManageModal() {
  const { connectors, setConnectors, manageConnectorId, closeManage, openConnectProtect } = useBo();
  const c = connectors.find((x) => x.id === manageConnectorId) ?? null;
  const [alerts, setAlerts] = useState(true);
  const [syncSpend, setSyncSpend] = useState(true);

  if (!c) return null;

  function patch(partial: Partial<UserConnector>) {
    setConnectors((prev) => prev.map((x) => (x.id === c!.id ? { ...x, ...partial } : x)));
  }

  return (
    <div className="fixed inset-0 z-[65] flex items-center justify-center bg-[rgba(20,38,83,0.4)] p-4">
      <div
        role="dialog"
        aria-modal
        className="w-full max-w-md rounded-[16px] bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <ServiceLogo kind={c.kind} size={40} />
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-[var(--leash-navy)]">Manage {c.name}</h2>
            <p className="mt-1 text-sm text-[var(--leash-muted)]">{c.useCase}</p>
          </div>
          <button type="button" className="rounded-[9px] px-2 py-1 text-sm text-[var(--leash-muted)]" onClick={closeManage}>
            ✕
          </button>
        </div>

        <div className="mt-5 space-y-3">
          <Toggle
            label="Spend alerts"
            blurb="Email/Slack when Leash holds or freezes related spend"
            on={alerts}
            onChange={setAlerts}
          />
          <Toggle
            label="Sync live spend"
            blurb="Pull campaign / card activity into the purchase registry"
            on={syncSpend}
            onChange={setSyncSpend}
          />
          <div className="rounded-[12px] border border-[var(--leash-border)] px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-[var(--leash-navy)]">Leash protection</div>
                <div className="text-xs text-[var(--leash-muted)]">
                  {c.protected
                    ? "Spend through this connector must clear Leash first"
                    : "Not protected — agents can bypass Leash on this rail"}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  closeManage();
                  openConnectProtect(c.id);
                }}
                className={`shrink-0 rounded-[9px] px-3 py-1.5 text-xs font-bold ${
                  c.protected
                    ? "bg-[var(--leash-blue-soft)] text-[var(--leash-blue)]"
                    : "bg-[var(--leash-canvas)] text-[var(--leash-muted)]"
                }`}
              >
                {c.protected ? "Protected" : "Not protected"}
              </button>
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              patch({ status: "off", protected: false });
              closeManage();
            }}
            className="rounded-[12px] border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700"
          >
            Disconnect
          </button>
          <div className="flex-1" />
          <button
            type="button"
            onClick={closeManage}
            className="rounded-[12px] bg-[var(--leash-navy)] px-4 py-2 text-xs font-semibold text-white"
          >
            Done
          </button>
        </div>
      </div>
      <button type="button" className="absolute inset-0 -z-10" aria-label="Close" onClick={closeManage} />
    </div>
  );
}

export function ConnectorProtectModal() {
  const { connectors, setConnectors, connectProtectId, closeConnectProtect } = useBo();
  const c = connectors.find((x) => x.id === connectProtectId) ?? null;
  if (!c) return null;
  const unprotecting = c.protected;

  return (
    <div className="fixed inset-0 z-[66] flex items-center justify-center bg-[rgba(20,38,83,0.4)] p-4">
      <div role="dialog" aria-modal className="w-full max-w-md rounded-[16px] bg-white p-6 shadow-xl">
        <div className="flex items-start gap-3">
          <ServiceLogo kind={c.kind} size={40} />
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-[var(--leash-navy)]">
              {unprotecting ? `Remove protection on ${c.name}?` : `Protect ${c.name}?`}
            </h2>
            <p className="mt-1 text-sm text-[var(--leash-muted)]">{c.group}</p>
          </div>
          <button type="button" className="text-[var(--leash-muted)]" onClick={closeConnectProtect}>
            ✕
          </button>
        </div>
        <p
          className={`mt-4 rounded-[12px] px-3 py-2 text-sm ring-1 ${
            unprotecting
              ? "bg-rose-50 text-rose-800 ring-rose-200"
              : "bg-[var(--leash-blue-soft)] text-[var(--leash-navy)] ring-[var(--leash-blue)]/30"
          }`}
        >
          {unprotecting
            ? `${c.name} will stay connected, but Leash will no longer gate spend on this rail. Agents may charge without a mandate check.`
            : `Leash will require a Protected mandate before any spend routed through ${c.name}. Alerts still fire on holds.`}
        </p>
        <p className="mt-3 text-xs text-[var(--leash-muted)]">{c.useCase}</p>
        <div className="mt-6 flex gap-2">
          <button
            type="button"
            onClick={closeConnectProtect}
            className="flex-1 rounded-[12px] border border-[var(--leash-border)] py-2.5 text-sm font-medium"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              setConnectors((prev) =>
                prev.map((x) => (x.id === c.id ? { ...x, protected: !unprotecting } : x)),
              );
              closeConnectProtect();
            }}
            className={`flex-1 rounded-[12px] py-2.5 text-sm font-semibold text-white ${
              unprotecting ? "bg-rose-600" : "bg-[var(--leash-navy)]"
            }`}
          >
            {unprotecting ? "Unprotect" : "Protect"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Toggle({
  label,
  blurb,
  on,
  onChange,
}: {
  label: string;
  blurb: string;
  on: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!on)}
      className="flex w-full items-center gap-3 rounded-[12px] border border-[var(--leash-border)] px-3 py-2.5 text-left"
    >
      <span
        className={`grid h-6 w-10 place-items-center rounded-full ${on ? "bg-[var(--leash-blue)]" : "bg-[#d1d5db]"}`}
      >
        <span className={`h-4 w-4 rounded-full bg-white transition-transform ${on ? "translate-x-2" : "-translate-x-2"}`} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-[var(--leash-navy)]">{label}</span>
        <span className="block text-xs text-[var(--leash-muted)]">{blurb}</span>
      </span>
    </button>
  );
}
