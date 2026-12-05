/**
 * L6 — duplicates.
 *   cart fingerprint = sha256(merchant domain + normalized, sorted cart lines + amount)
 */
import { createHash } from "node:crypto";
import type { CartItem, PayRequestBody } from "../types";

export const normalizeText = (t: string) =>
  t
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

function normalizeLine(i: CartItem): string {
  return `${normalizeText(i.description)}×${i.qty}@${Number(i.unitPrice).toFixed(2)}`;
}

/** Same merchant + same cart (order-insensitive) + same amount → same fingerprint. */
export function cartFingerprint(req: Pick<PayRequestBody, "merchant" | "cart" | "amount">): string {
  const lines = req.cart.map(normalizeLine).sort().join("|");
  const payload = `${req.merchant.domain.toLowerCase()}\n${lines}\n${Number(req.amount).toFixed(2)}`;
  return createHash("sha256").update(payload).digest("hex").slice(0, 32);
}
