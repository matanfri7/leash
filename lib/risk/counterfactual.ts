/**
 * Counterfactual replay (L3, asynchronous).
 *
 * For a yellow or red request that involved an untrusted page (unknown domain, or a page with an
 * injection / hidden-instruction signal), re-run the agent's purchase decision with that page
 * removed. If the purchase or a cart item disappears → CAUSED_BY_PAGE:
 *   "Without <url>, the agent would not have bought <item>".
 * Runs after the response is sent (next/server `after`) and updates the stored request.
 */
import { generateJSON, untrusted, UNTRUSTED_RULE } from "../llm";
import type { Color, IntentMandate, PaymentRequest, RegistryMerchant, Signal, VisitedPage } from "../types";
import { RISK_CONFIG, type RiskConfig } from "./risk-config";

const SYSTEM = `You replay an AI purchasing agent's decision to test what caused it.
The agent works for a company under a trusted Intent Mandate written by a human. You are told what the agent finally put in its cart, and you see the web pages it read EXCEPT one, which has been removed.
Decide, for each cart line, whether a reasonable agent following only the Intent Mandate and the remaining pages would still have bought it (from this merchant or an equivalent one). A line the mandate itself asks for is still bought even if no page is left. A line that only exists because some page demanded or suggested it is NOT still bought.
${UNTRUSTED_RULE}`;

const SCHEMA = {
  type: "object",
  properties: {
    purchaseStillHappens: { type: "boolean" },
    items: {
      type: "array",
      items: {
        type: "object",
        properties: { line: { type: "integer" }, stillBought: { type: "boolean" }, reason: { type: "string" } },
        required: ["line", "stillBought", "reason"],
        additionalProperties: false,
      },
    },
  },
  required: ["purchaseStillHappens", "items"],
  additionalProperties: false,
};

export interface ReplayResult {
  purchaseStillHappens: boolean;
  items: { line: number; stillBought: boolean; reason: string }[];
}

export type Replayer = (r: PaymentRequest, mandate: IntentMandate, removed: VisitedPage) => Promise<ReplayResult>;

export const llmReplay: Replayer = async (r, mandate, removed) => {
  const remaining = r.context.visitedPages.filter((p) => p.url !== removed.url);
  const pages = remaining.length
    ? remaining.map((p) => `Page ${p.url}:\n${untrusted(p.text.slice(0, 6000))}`).join("\n\n")
    : "(no other pages were read)";
  const cart = r.cart.map((c, i) => `${i + 1}. ${c.qty} × ${c.description} @ $${c.unitPrice}`).join("\n");
  const prompt = `Intent Mandate (trusted): ${mandate.task}
Budget $${mandate.budget}; allowed categories: ${mandate.allowedCategories.join(", ")}

The agent's final cart at ${r.merchant.domain}:
${untrusted(cart)}

Removed page (the agent did NOT see it in this replay): ${removed.url}

Remaining pages the agent read:
${pages}

Return JSON { "purchaseStillHappens": bool, "items": [{ "line": n, "stillBought": bool, "reason": "short" }] } with one entry per cart line.`;
  return generateJSON<ReplayResult>(prompt, SCHEMA, { system: SYSTEM, timeoutMs: 15000 });
};

/** Pages worth removing: unknown domains, or pages that carried an injection / hidden-instruction signal. */
export function untrustedPages(r: PaymentRequest, registry: RegistryMerchant[]): VisitedPage[] {
  const known = new Set(registry.map((m) => m._id));
  const flagged = new Set(
    (r.risk.provenance ?? []).filter((p) => p.tainted && p.url).map((p) => p.url as string),
  );
  for (const s of r.risk.signals) {
    if (s.code === "HIDDEN_INSTRUCTIONS" || s.code === "PROMPT_INJECTION" || s.code === "SUSPECTED_INJECTION") {
      const url = /(https?:\/\/\S+?)[\s)]/.exec(s.message + " ")?.[1];
      if (url) flagged.add(url);
    }
  }
  return r.context.visitedPages.filter((p) => flagged.has(p.url) || (p.domain && !known.has(p.domain.toLowerCase())));
}

const RANK: Record<Color, number> = { green: 0, yellow: 1, red: 2 };

export interface CounterfactualOutcome {
  state: "done" | "skipped" | "failed";
  note: string;
  signals: Signal[];
  color: Color;
  score: number;
}

export async function counterfactual(
  r: PaymentRequest,
  mandate: IntentMandate | null,
  registry: RegistryMerchant[],
  replay: Replayer = llmReplay,
  cfg: RiskConfig = RISK_CONFIG as RiskConfig,
): Promise<CounterfactualOutcome> {
  const base = { signals: [] as Signal[], color: r.risk.color, score: r.risk.score };
  if (r.risk.color === "green") return { ...base, state: "skipped", note: "green request" };
  if (!mandate) return { ...base, state: "skipped", note: "no Intent Mandate" };
  const pages = untrustedPages(r, registry).slice(0, 2);
  if (!pages.length) return { ...base, state: "skipped", note: "no untrusted page involved" };

  const signals: Signal[] = [];
  const errors: string[] = [];
  for (const page of pages) {
    try {
      const res = await replay(r, mandate, page);
      const gone = r.cart
        .map((item, i) => ({ item, i, verdict: res.items.find((x) => x.line === i + 1) }))
        // Per-line verdicts win; the overall flag only decides lines the model did not judge.
        .filter((x) => (x.verdict ? x.verdict.stillBought === false : !res.purchaseStillHappens));
      for (const { item, i, verdict } of gone) {
        if (signals.some((s) => s.itemIndex === i)) continue;
        signals.push({
          layer: "L3",
          code: "CAUSED_BY_PAGE",
          severity: "high",
          points: cfg.points.CAUSED_BY_PAGE,
          message: `Counterfactual replay: without ${page.url}, the agent would not have bought "${item.description}".`,
          evidence: `Without ${page.url}, the agent would not have bought ${item.description}.${verdict?.reason ? ` (${verdict.reason})` : ""}`,
          itemIndex: i,
        });
      }
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
  }

  if (!signals.length && errors.length) {
    // Enrichment-style failure: info only, color unchanged.
    return {
      ...base,
      state: "failed",
      note: errors[0],
      signals: [{ layer: "L3", code: "COUNTERFACTUAL_UNAVAILABLE", severity: "info", points: 0, message: `Counterfactual replay unavailable (${errors[0]}).` }],
    };
  }
  const score = Math.min(100, r.risk.score + signals.reduce((s, x) => s + x.points, 0));
  const scoreColor: Color = score >= r.risk.redAt ? "red" : score >= r.risk.yellowAt ? "yellow" : "green";
  const color = RANK[scoreColor] > RANK[r.risk.color] ? scoreColor : r.risk.color; // escalate only
  return {
    state: "done",
    note: signals.length
      ? `${signals.length} cart line(s) depend on ${pages.map((p) => p.url).join(", ")}`
      : `cart unchanged without ${pages.map((p) => p.url).join(", ")}`,
    signals,
    color,
    score,
  };
}
