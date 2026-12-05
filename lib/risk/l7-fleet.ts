/**
 * L7 — fleet-level checks (pure; the fleet context is prefetched by lib/payments.ts).
 *   SPLIT_PURCHASE  2+ requests (any agents) to the same merchant within 60 min, each under the
 *                   per-transaction limit but together above it → +45
 */
import type { Agent, PayRequestBody, Signal } from "../types";
import type { FleetContext, FleetRequest } from "./fleet-context";
import type { RiskConfig } from "./risk-config";

const MIN = 60_000;
const ago = (fleet: FleetContext, d: Date) => fleet.now.getTime() - new Date(d).getTime();
const when = (d: Date) => new Date(d).toISOString().slice(11, 19) + " UTC";
const money = (n: number) => `$${n.toLocaleString("en-US")}`;
const agentName = (fleet: FleetContext, id: string) => fleet.agents.find((a) => a._id === id)?.name ?? id;
const link = (fleet: FleetContext, r: FleetRequest) => ({ label: `${agentName(fleet, r.agentId)} ${money(r.amount)}`, href: `/requests/${r._id}` });

export function runL7(req: PayRequestBody, agent: Agent, fleet: FleetContext, cfg: RiskConfig): Signal[] {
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

  return out;
}
