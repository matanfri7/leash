"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import LeashLogo from "@/components/brand/LeashLogo";
import CopilotPane from "./CopilotPane";
import { BoProvider, useBo } from "./BoContext";

const NAV = [
  { href: "/", label: "Fleet", match: (p: string) => p === "/" },
  { href: "/ops", label: "Live Ops", match: (p: string) => p.startsWith("/ops") },
  { href: "/connectors", label: "Connectors", match: (p: string) => p.startsWith("/connectors") },
  { href: "/mandates", label: "Budgets", match: (p: string) => p.startsWith("/mandates") },
  { href: "/audit", label: "Audit", match: (p: string) => p.startsWith("/audit") },
] as const;

function ShellInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { copilotMode, setCopilotMode, select } = useBo();

  if (pathname.startsWith("/m/")) return <>{children}</>;

  return (
    <div className="flex min-h-full flex-1">
      <aside className="sticky top-0 flex h-screen w-[200px] shrink-0 flex-col border-r border-[var(--leash-border)] bg-[#080B10] px-3 py-4">
        <Link
          href="/"
          className="mb-8 flex items-center gap-2.5 px-2"
          onClick={() => select({ type: "page", name: "Fleet map" })}
        >
          <LeashLogo size={30} />
          <div>
            <div className="text-sm font-bold tracking-tight text-slate-50">Leash</div>
            <div className="text-[10px] uppercase tracking-[0.14em] text-slate-500">Payment harness</div>
          </div>
        </Link>

        <nav className="flex flex-1 flex-col gap-0.5">
          {NAV.map((item) => {
            const active = item.match(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => select({ type: "page", name: item.label })}
                className={`rounded-lg px-3 py-2 text-sm transition-colors ${
                  active
                    ? "bg-[#151B24] font-semibold text-slate-50"
                    : "text-slate-400 hover:bg-[#10151C] hover:text-slate-200"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {copilotMode === "hidden" && (
          <button
            type="button"
            onClick={() => setCopilotMode("docked")}
            className="mb-2 rounded-lg border border-[var(--leash-border)] px-3 py-2 text-xs text-slate-300 hover:border-emerald-700/40"
          >
            Show co-pilot
          </button>
        )}
      </aside>

      <div className="flex min-w-0 flex-1">
        {copilotMode !== "fullscreen" && (
          <main className="flex min-w-0 flex-1 flex-col overflow-auto bg-[#0A0D12]">{children}</main>
        )}
        <CopilotPane />
      </div>
    </div>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <BoProvider>
      <ShellInner>{children}</ShellInner>
    </BoProvider>
  );
}
