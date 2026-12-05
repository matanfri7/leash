"use client";

import { useState } from "react";
import { ServiceLogo } from "@/components/brand/ServiceLogos";
import { useBo } from "@/components/shell/BoContext";

export default function ConnectModal() {
  const { connectModal, closeConnect, completeConnect } = useBo();
  const [step, setStep] = useState<"auth" | "done">("auth");
  const [busy, setBusy] = useState(false);

  if (!connectModal) return null;

  async function simulateOAuth() {
    setBusy(true);
    await new Promise((r) => setTimeout(r, 900));
    setBusy(false);
    setStep("done");
    setTimeout(() => {
      if (connectModal) completeConnect(connectModal.id);
      setStep("auth");
    }, 700);
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[rgba(20,38,83,0.35)] p-4">
      <div
        role="dialog"
        aria-modal
        className="w-full max-w-md rounded-[16px] bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <ServiceLogo kind={connectModal.kind} size={40} />
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-[var(--leash-navy)]">Connect {connectModal.name}</h2>
            <p className="mt-1 text-sm text-[var(--leash-muted)]">
              Demo OAuth — Leash never stores your password. In production this opens {connectModal.name}&apos;s
              consent screen.
            </p>
          </div>
          <button
            type="button"
            className="rounded-[9px] px-2 py-1 text-sm text-[var(--leash-muted)] hover:bg-[var(--leash-canvas)]"
            onClick={() => {
              setStep("auth");
              closeConnect();
            }}
          >
            ✕
          </button>
        </div>

        {step === "auth" ? (
          <div className="mt-6 space-y-3">
            <div className="rounded-[12px] bg-[var(--leash-canvas)] p-3 text-xs leading-relaxed text-[var(--leash-navy)]">
              {connectModal.useCase}
            </div>
            <div className="rounded-[12px] border border-[var(--leash-border)] p-3 text-xs text-[var(--leash-muted)]">
              Permissions: read account · send spend requests through Leash · receive hold alerts
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void simulateOAuth()}
              className="w-full rounded-[12px] bg-[var(--leash-navy)] py-3 text-sm font-semibold text-white hover:bg-[var(--leash-blue)] disabled:opacity-60"
            >
              {busy ? "Connecting…" : `Continue with ${connectModal.name}`}
            </button>
            <button
              type="button"
              onClick={() => {
                setStep("auth");
                closeConnect();
              }}
              className="w-full rounded-[12px] border border-[var(--leash-border)] py-2.5 text-sm font-medium text-[var(--leash-navy)]"
            >
              Cancel
            </button>
          </div>
        ) : (
          <div className="mt-8 text-center text-sm font-semibold text-[var(--leash-ok)]">Connected ✓</div>
        )}
      </div>
      <button type="button" className="absolute inset-0 -z-10 cursor-default" aria-label="Close" onClick={closeConnect} />
    </div>
  );
}
