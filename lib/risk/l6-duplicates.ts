/**
 * L6 — duplicates (pure; the fleet context is prefetched by lib/payments.ts).
 *   cart fingerprint = sha256(merchant domain + normalized, sorted cart lines + amount)
 *   DUPLICATE_REQUEST      same agent + same fingerprint within 30 min → red if already charged, else +40
 *   MANDATE_ALREADY_FULFILLED  spend against an Intent Mandate already marked fulfilled → +50
 *   ALREADY_OWNED          a cart line matches a company subscription it already has → +30
 *   CROSS_AGENT_DUPLICATE  another agent, same fingerprint (or same merchant + fuzzy-similar cart) within 24h → +40
 */
import { createHash } from "node:crypto";
import type { Agent, CartItem, IntentMandate, PayRequestBody, Signal } from "../types";
import type { FleetContext, FleetRequest } from "./fleet-context";
import type { RiskConfig } from "./risk-config";
import { tokens } from "./l3-provenance";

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

export function jaccard(a: string[], b: string[]): number {
  const A = new Set(a);
  const B = new Set(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}
export const cartTokens = (cart: CartItem[]) => tokens(cart.map((i) => i.description).join(" "));

export function runL6(
  req: PayRequestBody,
  agent: Agent,
  mandate: IntentMandate | null,
  fleet: FleetContext,
  cfg: RiskConfig,
): Signal[] {
  const out: Signal[] = [];
  const P = cfg.points;
  const fp = cartFingerprint(req);
  const domain = req.merchant.domain.toLowerCase();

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
  // MANDATE_ALREADY_FULFILLED: the task was already done (finish() after a successful checkout).
  if (mandate?.fulfilled) {
    out.push({
      layer: "L6",
      code: "MANDATE_ALREADY_FULFILLED",
      severity: "high",
      points: P.MANDATE_ALREADY_FULFILLED,
      message: `The Intent Mandate "${mandate.task}" was already fulfilled${mandate.fulfilledAt ? ` at ${when(mandate.fulfilledAt)}` : ""}; this is extra spend against a finished task.`,
      evidence: `mandate ${mandate._id}: spent $${mandate.spent} of $${mandate.budget}, fulfilled`,
    });
  }

  // ALREADY_OWNED: the company already has this subscription / license.
  for (const [i, item] of req.cart.entries()) {
    const it = tokens(item.description);
    const owned = fleet.subscriptions.find((sub) => {
      const pt = tokens(sub.product);
      const overlap = it.filter((t) => pt.includes(t)).length;
      const brand = sub.vendor.toLowerCase().replace(/[^a-z0-9]/g, "");
      return (sub.domain === domain && overlap >= 1) || (overlap >= 2 && it.includes(brand));
    });
    if (owned) {
      out.push({
        layer: "L6",
        code: "ALREADY_OWNED",
        severity: "medium",
        points: P.ALREADY_OWNED,
        message: `The company already owns "${owned.product}" (${owned.vendor}${owned.seats ? `, ${owned.seats} seats` : ""}${owned.renewsAt ? `, renews ${new Date(owned.renewsAt).toISOString().slice(0, 10)}` : ""}).`,
        evidence: `cart line ${i + 1}: ${item.qty} × ${item.description} ↔ subscription ${owned._id}`,
        itemIndex: i,
      });
      break; // one signal per request
    }
  }

  // CROSS_AGENT_DUPLICATE: another agent bought the same cart (or a fuzzy-similar one at the same merchant) within 24h.
  const myTokens = cartTokens(req.cart);
  const cross = fleet.requests
    .filter((r) => r.agentId !== agent._id && ago(fleet, r.createdAt) <= cfg.l6.crossAgentWindowHours * 60 * MIN)
    .map((r) => ({
      r,
      exact: r.fingerprint === fp,
      sim: r.merchant.domain.toLowerCase() === domain ? jaccard(myTokens, cartTokens(r.cart)) : 0,
    }))
    .filter((x) => x.exact || x.sim >= cfg.l6.fuzzyItemSimilarity)
    .sort((a, b) => Number(b.exact) - Number(a.exact) || b.sim - a.sim)[0];
  if (cross) {
    const who = fleet.agents.find((a) => a._id === cross.r.agentId)?.name ?? cross.r.agentId;
    out.push({
      layer: "L6",
      code: "CROSS_AGENT_DUPLICATE",
      severity: "high",
      points: P.CROSS_AGENT_DUPLICATE,
      message: `${who} already requested ${cross.exact ? "the same cart" : "a very similar cart"} at ${cross.r.merchant.domain} at ${when(cross.r.createdAt)} ($${cross.r.amount}${cross.r.charged ? ", charged" : ""}).`,
      evidence: cross.exact
        ? `cart fingerprint ${fp.slice(0, 12)}… matches ${cross.r._id}`
        : `cart similarity ${(cross.sim * 100).toFixed(0)}% with ${cross.r._id}: ${cross.r.cart.map((i) => `${i.qty} × ${i.description}`).join("; ")}`,
      links: [link(cross.r, `${who}'s request`)],
    });
  }
  return out;
}
