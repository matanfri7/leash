import type { Agent, PayRequestBody, Signal } from "../types";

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

export function runL4(
  req: PayRequestBody,
  agent: Agent,
  recent: { last5min: number; declinesLast10min: number },
): Signal[] {
  const out: Signal[] = [];
  const cat = req.merchant.category.toLowerCase();
  const sameCat = agent.history.filter((h) => h.category.toLowerCase() === cat).map((h) => h.amount);
  const baseline = sameCat.length >= 5 ? sameCat : agent.history.map((h) => h.amount);

  if (baseline.length) {
    const { med, z } = robustZ(req.amount, baseline);
    const basis = sameCat.length >= 5 ? `${cat} purchases` : "all purchases";
    if (z > 5) {
      out.push({
        layer: "L4",
        code: "AMOUNT_EXTREME",
        severity: "high",
        points: 35,
        message: `$${req.amount} is far above this agent's usual ${basis} (median $${med}, z = ${z.toFixed(1)}).`,
      });
    } else if (z > 3) {
      out.push({
        layer: "L4",
        code: "AMOUNT_ANOMALY",
        severity: "medium",
        points: 20,
        message: `$${req.amount} is unusually high for this agent's ${basis} (median $${med}, z = ${z.toFixed(1)}).`,
      });
    }
  }

  if (recent.last5min > 3) {
    out.push({
      layer: "L4",
      code: "HIGH_VELOCITY",
      severity: "medium",
      points: 20,
      message: `${recent.last5min} payment requests from this agent in the last 5 minutes.`,
    });
  }
  if (recent.declinesLast10min >= 1) {
    out.push({
      layer: "L4",
      code: "REPEAT_DECLINES",
      severity: "medium",
      points: 15,
      message: `${recent.declinesLast10min} declined request(s) from this agent in the last 10 minutes.`,
    });
  }
  return out;
}
