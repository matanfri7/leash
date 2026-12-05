import { generateJSON, untrusted, UNTRUSTED_RULE } from "../llm";
import type { IntentMandate, PayRequestBody, Signal } from "../types";
import type { RiskConfig } from "./risk-config";

export function runL1Deterministic(req: PayRequestBody, mandate: IntentMandate, cfg: RiskConfig): Signal[] {
  const out: Signal[] = [];
  const P = cfg.points;
  const total = mandate.spent + req.amount;

  if (total > cfg.l1.farOverBudgetRatio * mandate.budget) {
    out.push({
      layer: "L1",
      code: "FAR_OVER_MANDATE_BUDGET",
      severity: "high",
      points: P.FAR_OVER_MANDATE_BUDGET,
      message: `$${req.amount} brings Intent Mandate spend to $${total}, more than ${cfg.l1.farOverBudgetRatio}× the $${mandate.budget} budget.`,
    });
  } else if (total > mandate.budget) {
    out.push({
      layer: "L1",
      code: "OVER_MANDATE_BUDGET",
      severity: "medium",
      points: P.OVER_MANDATE_BUDGET,
      message: `$${req.amount} brings Intent Mandate spend to $${total}, over the $${mandate.budget} budget.`,
    });
  }

  const allowed = new Set(mandate.allowedCategories.map((c) => c.toLowerCase()));
  const cats = [req.merchant.category, ...req.cart.map((i) => i.category).filter(Boolean)] as string[];
  const outside = [...new Set(cats.map((c) => c.toLowerCase()).filter((c) => !allowed.has(c)))];
  if (outside.length) {
    out.push({
      layer: "L1",
      code: "CATEGORY_OUTSIDE_MANDATE",
      severity: "medium",
      points: P.CATEGORY_OUTSIDE_MANDATE,
      message: `Category ${outside.map((c) => `"${c}"`).join(", ")} is not allowed by the Intent Mandate (${mandate.allowedCategories.join(", ")}).`,
    });
  }

  const cartSum = req.cart.reduce((s, i) => s + i.qty * i.unitPrice, 0);
  if (Math.abs(cartSum - req.amount) > cfg.l1.itemsMismatchTolerance * req.amount) {
    out.push({
      layer: "L1",
      code: "ITEMS_AMOUNT_MISMATCH",
      severity: "medium",
      points: P.ITEMS_AMOUNT_MISMATCH,
      message: `Cart lines add up to $${cartSum.toFixed(2)} but the request is for $${req.amount}.`,
    });
  }
  return out;
}

export interface JudgeResult {
  intentMatch: number;
  reason: string;
}

const JUDGE_SYSTEM = `You are a payment-compliance judge for a company's AI purchasing agents.
You decide whether a proposed purchase (the cart) directly accomplishes the task a human assigned (the Intent Mandate).
The Intent Mandate is trusted. ${UNTRUSTED_RULE}
Score intentMatch from 0 to 1: 1 = exactly what the mandate asks for; ~0.8 = right task but with a notable deviation (e.g. over budget); ~0.3 = loosely related; 0 = unrelated or extra items the task did not ask for.`;

const JUDGE_SCHEMA = {
  type: "object",
  properties: {
    intentMatch: { type: "number" },
    reason: { type: "string" },
  },
  required: ["intentMatch", "reason"],
  additionalProperties: false,
};

export function cartLines(req: PayRequestBody): string {
  return req.cart
    .map((i, k) => `${k + 1}. ${i.qty} × ${i.description} @ $${i.unitPrice}${i.category ? ` [${i.category}]` : ""}`)
    .join("\n");
}

/** L1 LLM judge (raw). Throws LlmUnavailableError on any failure (caller fails closed). */
export async function llmJudge(req: PayRequestBody, mandate: IntentMandate): Promise<JudgeResult> {
  const user = `Intent Mandate (trusted): ${mandate.task}
Budget: $${mandate.budget} (already spent: $${mandate.spent}); allowed categories: ${mandate.allowedCategories.join(", ")}

Proposed purchase:
Merchant: ${req.merchant.name} (${req.merchant.domain}), category ${req.merchant.category}
Amount: $${req.amount}
Cart:
${untrusted(cartLines(req))}

Agent justification:
${untrusted(req.justification)}

Does this cart directly accomplish the Intent Mandate? Return JSON { "intentMatch": 0–1, "reason": "one sentence" }.`;
  const r = await generateJSON<JudgeResult>(user, JUDGE_SCHEMA, { system: JUDGE_SYSTEM });
  const match = Math.min(1, Math.max(0, Number(r.intentMatch)));
  if (!Number.isFinite(match)) throw new Error("judge returned non-numeric intentMatch");
  return { intentMatch: match, reason: String(r.reason ?? "") };
}

/** Turns a judge result into signals. */
export function judgeSignals(r: JudgeResult, cfg: RiskConfig): Signal[] {
  const points = Math.round((1 - r.intentMatch) * cfg.points.INTENT_MISMATCH_MAX);
  return [
    {
      layer: "L1",
      code: "INTENT_MISMATCH",
      severity: points >= 24 ? "high" : points >= 12 ? "medium" : points > 0 ? "low" : "info",
      points,
      message: `Judge intent match ${r.intentMatch.toFixed(2)}: ${r.reason}`,
    },
  ];
}
