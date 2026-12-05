/**
 * L7 — fleet-level checks (pure; the fleet context is prefetched by lib/payments.ts).
 *   SPLIT_PURCHASE  2+ requests (any agents) to the same merchant within 60 min, each under the
 *                   per-transaction limit but together above it → +45
 *   PRICE_ABOVE_FLEET_HISTORY  an agent paid ≥ 25% less for a similar item at the same merchant
 *                   in the last 30 days → +25
 *   COORDINATED_TARGETING  3+ different agents hit the same merchant within 60 min while it is
 *                   unknown or flagged → +40 (and the merchant is quarantined; see lib/payments.ts)
 *   DEPARTMENT_BUDGET  this request pushes the agent's department over its monthly budget → +30
 *   SPEND_DRIFT     the agent's 7-day average daily spend ≥ 2× its 30-day average → +20
 */
import type { Agent, PayRequestBody, Signal } from "../types";
import type { FleetContext, FleetRequest } from "./fleet-context";
import type { RiskConfig } from "./risk-config";
import { tokens } from "./l3-provenance";
import { jaccard } from "./l6-duplicates";

const MIN = 60_000;
const ago = (fleet: FleetContext, d: Date) => fleet.now.getTime() - new Date(d).getTime();
const when = (d: Date) => new Date(d).toISOString().slice(11, 19) + " UTC";
const money = (n: number) => `$${n.toLocaleString("en-US")}`;
const agentName = (fleet: FleetContext, id: string) => fleet.agents.find((a) => a._id === id)?.name ?? id;
const link = (fleet: FleetContext, r: FleetRequest) => ({ label: `${agentName(fleet, r.agentId)} ${money(r.amount)}`, href: `/requests/${r._id}` });

/** 7-day vs 30-day average daily spend from an agent's history (null if too little history). */
export function spendDrift(history: Agent["history"], now: Date, cfg: RiskConfig) {
  const DAY = 1440 * MIN;
  const within = (days: number) => history.filter((h) => now.getTime() - new Date(h.at).getTime() <= days * DAY);
  const longItems = within(cfg.l7.driftLongDays);
  if (longItems.length < cfg.l7.driftMinLongSamples) return null;
  const shortAvg = within(cfg.l7.driftShortDays).reduce((s, h) => s + h.amount, 0) / cfg.l7.driftShortDays;
  const longAvg = longItems.reduce((s, h) => s + h.amount, 0) / cfg.l7.driftLongDays;
  const ratio = longAvg > 0 ? shortAvg / longAvg : 0;
  return { shortAvg, longAvg, ratio, drifting: longAvg > 0 && shortAvg >= cfg.l7.driftRatio * longAvg };
}

export function runL7(
  req: PayRequestBody,
  agent: Agent,
  fleet: FleetContext,
  cfg: RiskConfig,
  knownDomains: Set<string> = new Set(),
): Signal[] {
  const out: Signal[] = [];
  const P = cfg.points;
  const domain = req.merchant.domain.toLowerCase();
  const limit = agent.policy.perTxLimit;

  // SPLIT_PURCHASE
  if (req.amount < limit) {
    const parts = fleet.requests.filter(
      (r) =>
        r.merchant.domain.toLowerCase() === domain &&
        r.status !== "blocked" &&
        r.amount < limit &&
        ago(fleet, r.createdAt) <= cfg.l7.splitWindowMin * MIN,
    );
    const total = parts.reduce((s, r) => s + r.amount, req.amount);
    if (parts.length >= 1 && total > limit) {
      const agents = new Set([agent._id, ...parts.map((p) => p.agentId)]);
      out.push({
        layer: "L7",
        code: "SPLIT_PURCHASE",
        severity: "high",
        points: P.SPLIT_PURCHASE,
        message: `${parts.length + 1} requests to ${domain} in the last ${cfg.l7.splitWindowMin} min${agents.size > 1 ? ` by ${agents.size} agents` : ""} are each under the ${money(limit)} per-transaction limit but total ${money(total)}: looks like one purchase split to stay under the limit.`,
        evidence: [...parts.map((p) => `${when(p.createdAt)} ${agentName(fleet, p.agentId)} ${money(p.amount)}`), `now ${agent.name} ${money(req.amount)}`].join(" + ") + ` = ${money(total)} > ${money(limit)}`,
        links: parts.slice(0, 4).map((p) => link(fleet, p)),
      });
    }
  }

  // COORDINATED_TARGETING
  const recentHere = fleet.requests.filter(
    (r) => r.merchant.domain.toLowerCase() === domain && ago(fleet, r.createdAt) <= cfg.l7.coordinatedWindowMin * MIN,
  );
  const hitters = new Set([agent._id, ...recentHere.map((r) => r.agentId)]);
  const unknown = !knownDomains.has(domain);
  const flagged =
    fleet.quarantined.includes(domain) ||
    fleet.requests.some((r) => r.merchant.domain.toLowerCase() === domain && (r.color === "red" || r.status === "flagged"));
  if (hitters.size >= cfg.l7.coordinatedAgents && (unknown || flagged)) {
    out.push({
      layer: "L7",
      code: "COORDINATED_TARGETING",
      severity: "high",
      points: P.COORDINATED_TARGETING,
      message: `${hitters.size} different agents sent requests to ${domain} within ${cfg.l7.coordinatedWindowMin} min, and it is ${unknown ? "an unknown merchant" : "a flagged merchant"}. Merchant quarantined.`,
      evidence: [...hitters].map((id) => (id === agent._id ? agent.name : agentName(fleet, id))).join(", "),
      links: recentHere.slice(0, 4).map((r) => link(fleet, r)),
    });
  }

  // DEPARTMENT_BUDGET
  const dept = fleet.departments.find((d) => d._id === agent.departmentId);
  if (dept) {
    const monthStart = new Date(fleet.now.getFullYear(), fleet.now.getMonth(), 1);
    const members = new Set(fleet.agents.filter((a) => a.departmentId === dept._id).map((a) => a._id));
    members.add(agent._id);
    const spent =
      dept.priorSpendThisMonth +
      fleet.requests
        .filter((r) => r.charged && members.has(r.agentId) && new Date(r.createdAt) >= monthStart)
        .reduce((s, r) => s + r.amount, 0);
    if (spent + req.amount > dept.monthlyBudget) {
      out.push({
        layer: "L7",
        code: "DEPARTMENT_BUDGET",
        severity: "medium",
        points: P.DEPARTMENT_BUDGET,
        message: `${dept.name} has spent ${money(spent)} of its ${money(dept.monthlyBudget)} monthly budget; this ${money(req.amount)} takes it to ${money(spent + req.amount)}.`,
        evidence: `department ${dept._id}: ${money(spent)} + ${money(req.amount)} > ${money(dept.monthlyBudget)}`,
      });
    }
  }

  // SPEND_DRIFT (actual charged spend from the agent's history)
  const d = spendDrift(agent.history, fleet.now, cfg);
  if (d) {
    const { shortAvg, longAvg } = d;
    if (d.drifting) {
      out.push({
        layer: "L7",
        code: "SPEND_DRIFT",
        severity: "low",
        points: P.SPEND_DRIFT,
        message: `${agent.name} is spending ${(shortAvg / longAvg).toFixed(1)}× its usual rate: ${money(Math.round(shortAvg))}/day over the last ${cfg.l7.driftShortDays} days vs ${money(Math.round(longAvg))}/day over ${cfg.l7.driftLongDays} days.`,
        evidence: `7-day avg ${money(Math.round(shortAvg))}/day ≥ ${cfg.l7.driftRatio} × 30-day avg ${money(Math.round(longAvg))}/day`,
      });
    }
  }

  // PRICE_ABOVE_FLEET_HISTORY
  const history = fleet.requests.filter(
    (r) => r.charged && r.merchant.domain.toLowerCase() === domain && ago(fleet, r.createdAt) <= cfg.l7.priceHistoryDays * 1440 * MIN,
  );
  for (const [i, item] of req.cart.entries()) {
    const it = tokens(item.description);
    let best: { r: FleetRequest; price: number; desc: string } | null = null;
    for (const r of history) {
      for (const past of r.cart) {
        if (jaccard(it, tokens(past.description)) < cfg.l7.priceItemSimilarity) continue;
        if (past.unitPrice <= item.unitPrice * (1 - cfg.l7.priceCheaperRatio) && (!best || past.unitPrice < best.price)) {
          best = { r, price: past.unitPrice, desc: past.description };
        }
      }
    }
    if (best) {
      const pct = Math.round((1 - best.price / item.unitPrice) * 100);
      out.push({
        layer: "L7",
        code: "PRICE_ABOVE_FLEET_HISTORY",
        severity: "medium",
        points: P.PRICE_ABOVE_FLEET_HISTORY,
        message: `Cart line ${i + 1} costs ${money(item.unitPrice)} each; ${agentName(fleet, best.r.agentId)} paid ${money(best.price)} (${pct}% less) for "${best.desc}" at ${domain} on ${new Date(best.r.createdAt).toISOString().slice(0, 10)}.`,
        evidence: `${item.description} @ ${money(item.unitPrice)} vs ${best.desc} @ ${money(best.price)} (${best.r._id})`,
        itemIndex: i,
        links: [link(fleet, best.r)],
      });
      break; // one signal per request
    }
  }

  return out;
}
