"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV = [
  { href: "/", label: "Live Ops", match: (p: string) => p === "/" },
  { href: "/agents", label: "Agents", match: (p: string) => p.startsWith("/agents") },
  { href: "/connectors", label: "MCP Connectors", match: (p: string) => p.startsWith("/connectors") },
  { href: "/mandates", label: "Mandates", match: (p: string) => p.startsWith("/mandates") },
  { href: "/audit", label: "Audit", match: (p: string) => p.startsWith("/audit") },
] as const;

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // Merchant mock storefronts stay chrome-free for agent browsing realism.
  if (pathname.startsWith("/m/")) return <>{children}</>;

  return (
    <div className="flex min-h-full flex-1">
      <aside className="sticky top-0 flex h-screen w-56 shrink-0 flex-col border-r border-slate-800/90 bg-[#05070b] px-3 py-4">
        <Link href="/" className="mb-6 flex items-center gap-2.5 px-2">
          <div className="grid h-8 w-8 place-items-center rounded-md bg-gradient-to-br from-emerald-400 to-sky-500 text-sm font-black text-slate-950">
            L
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-slate-50">Leash</div>
            <div className="text-[10px] uppercase tracking-[0.14em] text-slate-500">Agent control</div>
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
                    ? "bg-slate-800/90 font-semibold text-slate-50"
                    : "text-slate-400 hover:bg-slate-900 hover:text-slate-200"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto space-y-2 border-t border-slate-800/80 px-2 pt-4">
          <p className="text-[11px] leading-snug text-slate-500">
            Northstar Robotics · Ops console for Dana Okonkwo
          </p>
          <p className="font-mono text-[10px] text-slate-600">frontend branch</p>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col bg-[radial-gradient(ellipse_at_top,_rgba(30,41,59,0.45),_transparent_55%),_#07090d]">
        {children}
      </main>
    </div>
  );
}
