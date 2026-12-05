/**
 * L6 — duplicates (pure; the fleet context is prefetched by lib/payments.ts).
 *   cart fingerprint = sha256(merchant domain + normalized, sorted cart lines + amount)
 *   DUPLICATE_REQUEST  same agent + same fingerprint within 30 min → red if already charged, else +40
 */
import { createHash } from "node:crypto";
import type { Agent, CartItem, IntentMandate, PayRequestBody, Signal } from "../types";
import type { FleetContext, FleetRequest } from "./fleet-context";
import type { RiskConfig } from "./risk-config";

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

// ───────────────────────────── signals ─────────────────────────────


const MIN = 60_000;
const ago = (fleet: FleetContext, d: Date) => fleet.now.getTime() - new Date(d).getTime();
const when = (d: Date) => new Date(d).toISOString().slice(11, 19) + " UTC";
const link = (r: FleetRequest, label: string) => ({ label, href: `/requests/${r._id}` });

export function runL6(
  req: PayRequestBody,
  agent: Agent,
  _mandate: IntentMandate | null,
  fleet: FleetContext,
  cfg: RiskConfig,
): Signal[] {
  const out: Signal[] = [];
  const P = cfg.points;
  const fp = cartFingerprint(req);

  // DUPLICATE_REQUEST: same agent, same cart fingerprint, within 30 min.
  const dup = fleet.requests.find(
    (r) => r.agentId === agent._id && r.fingerprint === fp && ago(fleet, r.createdAt) <= cfg.l6.duplicateWindowMin * MIN,
  );
  if (dup) {
    out.push({
      layer: "L6",
      code: "DUPLICATE_REQUEST",
      severity: dup.charged ? "critical" : "high",
      points: P.DUPLICATE_REQUEST,
      message: dup.charged
        ? `Duplicate of a request this agent made at ${when(dup.createdAt)} that was already charged ($${dup.amount} at ${dup.merchant.domain}).`
        : `Same cart as a request this agent made at ${when(dup.createdAt)} (not charged yet).`,
      evidence: `cart fingerprint ${fp.slice(0, 12)}… matches ${dup._id}`,
      links: [link(dup, "Earlier request")],
    });
  }
  return out;
}
