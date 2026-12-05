"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MONK } from "@/lib/demo/monk";

const NAV = [
  { href: "/", label: "Live Ops", match: (p: string) => p === "/" },
  { href: "/agents", label: "Agents", match: (p: string) => p.startsWith("/agents") },
  { href: "/connectors", label: "MCP Connectors", match: (p: string) => p.startsWith("/connectors") },
  { href: "/mandates", label: "Playbooks", match: (p: string) => p.startsWith("/mandates") },
  { href: "/audit", label: "Audit", match: (p: string) => p.startsWith("/audit") },
] as const;

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname.startsWith("/m/")) return <>{children}</>;

  return (
    <div className="flex min-h-full flex-1">
      <aside className="sticky top-0 flex h-screen w-[220px] shrink-0 flex-col border-r border-[var(--monk-border)] bg-[#07090c] px-3 py-4">
        <Link href="/" className="mb-7 flex items-center gap-2.5 px-2">
          <div
            className="grid h-8 w-8 place-items-center rounded-md text-sm font-black text-[#07090c]"
            style={{ background: `linear-gradient(135deg, ${MONK.accent}, #5B8DEF)` }}
          >
            M
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-slate-50">{MONK.company}</div>
            <div className="text-[10px] uppercase tracking-[0.16em] text-slate-500">{MONK.productLine}</div>
          </div>
        </Link>

        <nav className="flex flex-1 flex-col gap-0.5">
          {NAV.map((item) => {
            const active = item.match(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-md px-3 py-2 text-sm transition-colors ${
                  active
                    ? "bg-[#161a20] font-semibold text-slate-50 ring-1 ring-[var(--monk-border)]"
                    : "text-slate-400 hover:bg-[#10141a] hover:text-slate-200"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto space-y-2 border-t border-[var(--monk-border)] px-2 pt-4">
          <p className="text-[11px] leading-snug text-slate-500">
            Control plane for {MONK.buyerShort}. Powered by Leash.
          </p>
          <p className="font-mono text-[10px] text-slate-600">localhost · awaiting Eric OK to push</p>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col bg-[radial-gradient(ellipse_at_top,_rgba(61,220,151,0.06),_transparent_50%),_#0b0d10]">
        {children}
      </main>
    </div>
  );
}
