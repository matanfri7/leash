"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import LeashLogo from "@/components/brand/LeashLogo";
import ProtectModal from "@/components/ProtectModal";
import CopilotPane, { FloatingComposer } from "./CopilotPane";
import { CopilotChatProvider } from "./CopilotChat";
import { BoProvider, useBo } from "./BoContext";
import ConnectModal from "@/components/connectors/ConnectModal";
import ManageModal, { ConnectorProtectModal } from "@/components/connectors/ManageModal";

const NAV = [
  { href: "/", label: "Home", match: (p: string) => p === "/" },
  { href: "/ops", label: "Live activity", match: (p: string) => p.startsWith("/ops") },
  { href: "/connectors", label: "Connections", match: (p: string) => p.startsWith("/connectors") },
  { href: "/mandates", label: "Budgets", match: (p: string) => p.startsWith("/mandates") },
  { href: "/audit", label: "History", match: (p: string) => p.startsWith("/audit") },
] as const;

function ShellChrome({
  children,
  pathname = "/",
}: {
  children: React.ReactNode;
  pathname?: string;
}) {
  const { copilotMode, select } = useBo();

  if (pathname.startsWith("/m/")) return <>{children}</>;

  // Live + hub stay one-viewport (no page scroll). Connections/Budgets/History may scroll.
  const lockViewport = pathname === "/" || pathname.startsWith("/ops");

  return (
    <div className="flex h-screen min-h-0 flex-1 overflow-hidden bg-[var(--leash-canvas)]">
      <aside className="flex h-full w-[220px] shrink-0 flex-col border-r border-[var(--leash-border)] bg-white px-3 py-4">
        <Link
          href="/"
          className="mb-6 flex items-center gap-2 px-2"
          onClick={() => select({ type: "page", name: "Home" })}
        >
          <LeashLogo size={30} wordmark />
        </Link>

        <nav className="flex flex-1 flex-col gap-1">
          {NAV.map((item) => {
            const active = item.match(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => select({ type: "page", name: item.label })}
                className={`rounded-[12px] px-3 py-2.5 text-sm transition-colors ${
                  active
                    ? "bg-[var(--leash-navy)] font-semibold text-white"
                    : "text-[var(--leash-navy)]/70 hover:bg-[var(--leash-canvas)] hover:text-[var(--leash-navy)]"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-[var(--leash-border)] px-2 pt-3 text-[11px] text-[var(--leash-muted)]">
          eric@company · Leash
        </div>
      </aside>

      <div className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden">
        {copilotMode !== "fullscreen" && (
          <main
            className={`flex min-h-0 min-w-0 flex-1 flex-col ${
              lockViewport ? "overflow-hidden" : "overflow-y-auto overscroll-contain"
            }`}
          >
            {children}
          </main>
        )}
        {/* Revnu: FloatingComposer = pill + sheet; CopilotPane = maximized only */}
        <FloatingComposer />
        <CopilotPane />
        <ConnectModal />
        <ManageModal />
        <ConnectorProtectModal />
        <ProtectModal />
      </div>
    </div>
  );
}

function ShellInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return <ShellChrome pathname={pathname}>{children}</ShellChrome>;
}

function ShellFallback({ children }: { children: React.ReactNode }) {
  return <ShellChrome pathname="/">{children}</ShellChrome>;
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <BoProvider>
      <CopilotChatProvider>
        <Suspense fallback={<ShellFallback>{children}</ShellFallback>}>
          <ShellInner>{children}</ShellInner>
        </Suspense>
      </CopilotChatProvider>
    </BoProvider>
  );
}
