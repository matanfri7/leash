import type {
  Agent,
  Decision,
  Layer,
  Mandate,
  PayRequestBody,
  RegistryMerchant,
  RiskResult,
  Signal,
} from "../types";
import { LLM_TIMEOUT_MS } from "../llm";
import { runL0 } from "./l0-policy";
import { runL1Deterministic, runL1Judge } from "./l1-mandate";
import { isSuspiciousMerchant, runL2 } from "./l2-merchant";
import { runL3 } from "./l3-manipulation";
import { runL4 } from "./l4-behavior";
import { decideFromScore, reviewThreshold } from "./trust";

export interface EngineInput {
  req: PayRequestBody;
  agent: Agent;
  mandate: Mandate | null;
  registry: RegistryMerchant[];
  recent: { last5min: number; declinesLast10min: number };
}

const ORDER: Record<Decision, number> = { approve: 0, review: 1, decline: 2 };
const maxDecision = (a: Decision, b: Decision) => (ORDER[a] >= ORDER[b] ? a : b);

function unavailable(layer: Layer, what: string, why: string): Signal {
  return {
    layer,
    code: "LAYER_UNAVAILABLE",
    severity: "medium",
    points: 0,
    message: `${what} unavailable (${why}). Failing closed: at least human review.`,
  };
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Runs a layer; any throw or timeout becomes a LAYER_UNAVAILABLE signal (fail closed). */
async function safeLayer(
  layer: Layer,
  what: string,
  fn: () => Promise<Signal[]> | Signal[],
): Promise<{ signals: Signal[]; failed: boolean }> {
  try {
    // small grace over the LLM timeout so the inner abort fires first
    const signals = await withTimeout(Promise.resolve().then(fn), LLM_TIMEOUT_MS + 500);
    return { signals, failed: false };
  } catch (e) {
    return { signals: [unavailable(layer, what, errMsg(e))], failed: true };
  }
}

async function l3Layer(input: EngineInput, suspiciousMerchant: boolean) {
  return safeLayer("L3", "Manipulation check", async () => {
    const r = await runL3(input.req, { suspiciousMerchant });
    return r.unavailable
      ? [...r.signals, unavailable("L3", "Injection classifier", r.unavailable)]
      : r.signals;
  });
}

export async function evaluate(input: EngineInput): Promise<RiskResult> {
  const { req, agent, mandate, registry, recent } = input;
  const suspiciousMerchant = isSuspiciousMerchant(req.merchant.domain, registry);

  // ---- L0: hard policy. Any violation → DECLINE, no scoring. ----
  const l0 = runL0(req, agent, mandate);
  if (l0.length) {
    // Still run L2 + L3 so the alert explains *why*. A critical L3 signal still freezes.
    const [l2, l3] = await Promise.all([
      safeLayer("L2", "Merchant check", () => runL2(req, agent, registry)),
      l3Layer(input, suspiciousMerchant),
    ]);
    const signals = [...l0, ...l2.signals, ...l3.signals];
    return {
      score: 100,
      decision: "decline",
      signals,
      freeze: signals.some((s) => s.severity === "critical"),
      reviewAt: reviewThreshold(agent.trust),
    };
  }

  // ---- L1–L4 in parallel, each fail-closed. ----
  const m = mandate as Mandate; // L0 guarantees an active mandate here
  const [l1det, l1judge, l2, l3, l4] = await Promise.all([
    safeLayer("L1", "Mandate check", () => runL1Deterministic(req, m)),
    safeLayer("L1", "Mandate judge (LLM)", async () => [await runL1Judge(req, m)]),
    safeLayer("L2", "Merchant check", () => runL2(req, agent, registry)),
    l3Layer(input, suspiciousMerchant),
    safeLayer("L4", "Behavior check", () => runL4(req, agent, recent)),
  ]);

  const signals = [...l1det.signals, ...l1judge.signals, ...l2.signals, ...l3.signals, ...l4.signals];
  const score = Math.min(100, signals.reduce((s, x) => s + x.points, 0));
  const reviewAt = reviewThreshold(agent.trust);

  if (signals.some((s) => s.severity === "critical")) {
    return { score, decision: "decline", signals, freeze: true, reviewAt };
  }

  let decision = decideFromScore(score, agent.trust);
  if (signals.some((s) => s.code === "LAYER_UNAVAILABLE")) {
    decision = maxDecision(decision, "review");
  }
  return { score, decision, signals, freeze: false, reviewAt };
}
