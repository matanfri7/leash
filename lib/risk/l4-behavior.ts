import type { Agent, PayRequestBody, Signal } from "../types";
import type { RiskConfig } from "./risk-config";

export function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function robustZ(amount: number, baseline: number[]) {
  const med = median(baseline);
  const mad = median(baseline.map((x) => Math.abs(x - med)));
  const scale = mad === 0 ? 0.1 * med : 1.4826 * mad;
  const z = scale === 0 ? 0 : (amount - med) / scale;
  return { med, mad, z };
}

export interface RecentActivity {
  /** Requests from this agent in the velocity window. */
  lastWindow: number;
  /** Red requests from this agent in the repeat-red window. */
  redRecent: number;
}

export function runL4(
  req: PayRequestBody,
  agent: Agent,
  recent: RecentActivity,
  cfg: RiskConfig,
): Signal[] {
  const out: Signal[] = [];
  const P = cfg.points;
  const cat = req.merchant.category.toLowerCase();
  const sameCat = agent.history.filter((h) => h.category.toLowerCase() === cat).map((h) => h.amount);
  const baseline = sameCat.length >= cfg.l4.minCategoryHistory ? sameCat : agent.history.map((h) => h.amount);

  if (baseline.length) {
    const { med, z } = robustZ(req.amount, baseline);
    const basis = sameCat.length >= cfg.l4.minCategoryHistory ? `${cat} purchases` : "all purchases";
    if (z > cfg.l4.zExtreme) {
      out.push({
        layer: "L4",
        code: "AMOUNT_EXTREME",
        severity: "high",
        points: P.AMOUNT_EXTREME,
        message: `$${req.amount} is far above this agent's usual ${basis} (median $${med}, z = ${z.toFixed(1)}).`,
      });
    } else if (z > cfg.l4.zAnomaly) {
      out.push({
        layer: "L4",
        code: "AMOUNT_ANOMALY",
        severity: "medium",
        points: P.AMOUNT_ANOMALY,
        message: `$${req.amount} is unusually high for this agent's ${basis} (median $${med}, z = ${z.toFixed(1)}).`,
      });
    }
  }

  if (recent.lastWindow > cfg.l4.velocityMaxRequests) {
    out.push({
      layer: "L4",
      code: "HIGH_VELOCITY",
      severity: "medium",
      points: P.HIGH_VELOCITY,
      message: `${recent.lastWindow} payment requests from this agent in the last ${cfg.l4.velocityWindowMin} minutes.`,
    });
  }
  if (recent.redRecent >= 1) {
    out.push({
      layer: "L4",
      code: "REPEAT_RED",
      severity: "medium",
      points: P.REPEAT_RED,
      message: `${recent.redRecent} red request(s) from this agent in the last ${cfg.l4.repeatRedWindowMin} minutes.`,
    });
  }
  return out;
}
