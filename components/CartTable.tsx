"use client";

import type { PaymentRequest, Signal } from "@/lib/types";
import { money } from "./ui";

const ITEM_TAG: Record<string, string> = {
  critical: "bg-red-600 text-white",
  high: "bg-rose-100 text-rose-700 ring-1 ring-rose-200",
  medium: "bg-amber-100 text-amber-800 ring-1 ring-amber-200",
  low: "bg-sky-100 text-[var(--leash-blue)] ring-1 ring-sky-200",
  info: "bg-[var(--leash-canvas)] text-[var(--leash-navy)]/80",
};

/** AP2 Cart: every line item on its own row, with its provenance and the signals about it. */
export function CartTable({ request: r }: { request: Pick<PaymentRequest, "cart" | "risk" | "amount"> }) {
  const byItem = new Map<number, Signal[]>();
  for (const s of r.risk.signals) {
    if (s.itemIndex === undefined) continue;
    byItem.set(s.itemIndex, [...(byItem.get(s.itemIndex) ?? []), s]);
  }
  const prov = r.risk.provenance ?? [];
  return (
    <div className="overflow-hidden rounded-lg ring-1 ring-[var(--leash-border)]">
      <div className="bg-white px-3 py-1.5 text-[11px] uppercase tracking-wider text-[var(--leash-muted)]">
        Cart ({r.cart.length} line item{r.cart.length === 1 ? "" : "s"}) · total {money(r.amount)}
      </div>
      <table className="w-full text-xs">
        <tbody>
          {r.cart.map((item, i) => {
            const sigs = byItem.get(i) ?? [];
            const p = prov.find((x) => x.target === "item" && x.itemIndex === i);
            return (
              <tr key={i} className={`border-t border-[var(--leash-border)] align-top ${sigs.some((s) => s.severity === "critical" || s.severity === "high") ? "bg-rose-50" : ""}`}>
                <td className="w-8 px-3 py-2 font-mono text-[var(--leash-muted)]">{i + 1}</td>
                <td className="px-2 py-2">
                  <div className="text-sm text-[var(--leash-navy)]">{item.description}</div>
                  <div className="mt-0.5 font-mono text-[var(--leash-muted)]">
                    {item.qty} × {money(item.unitPrice)} {item.category && <>· [{item.category}]</>}
                  </div>
                  {p && (
                    <div className={`mt-1 ${p.tainted ? "text-rose-700" : p.source === "mandate" ? "text-emerald-700" : "text-[var(--leash-muted)]"}`}>
                      {p.source === "mandate" && "↳ from the Intent Mandate"}
                      {p.source === "none" && "↳ no source found (not in the mandate or any visited page)"}
                      {p.source === "page" && (
                        <>
                          ↳ Introduced by <span className="font-mono">{p.url}</span>
                          {p.snippet && <>: &lsquo;{p.snippet}&rsquo;</>}
                          {p.tainted && <span className="ml-1 font-bold">(page carries an injection)</span>}
                        </>
                      )}
                    </div>
                  )}
                  {sigs.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {sigs.map((s, k) => (
                        <span key={k} title={s.message} className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${ITEM_TAG[s.severity]}`}>
                          {s.code}
                          {s.points > 0 ? ` +${s.points}` : ""}
                        </span>
                      ))}
                    </div>
                  )}
                </td>
                <td className="px-3 py-2 text-right font-mono text-sm text-[var(--leash-navy)]">{money(item.qty * item.unitPrice)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
