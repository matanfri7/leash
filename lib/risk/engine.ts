import type {
  Agent,
  Color,
  IntentMandate,
  Layer,
  PayRequestBody,
  ProvenanceEntry,
  RegistryMerchant,
  RiskResult,
  Signal,
} from "../types";
import { runL0 } from "./l0-policy";
import { judgeSignals, llmJudge, runL1Deterministic, unrelatedByRules, type JudgeResult } from "./l1-mandate";
import { isSuspiciousMerchant, runL2 } from "./l2-merchant";
import { classifyInjection, runL3, type Classifier } from "./l3-manipulation";
import { runL4, type RecentActivity } from "./l4-behavior";
import { runL6 } from "./l6-duplicates";
import { runL7 } from "./l7-fleet";
import type { FleetContext } from "./fleet-context";
import { RISK_CONFIG, yellowThreshold, type RiskConfig } from "./risk-config";

/** LLM-backed checks, injectable so the labeled test suite can run deterministically. */
export interface EngineDeps {
  judge: (req: PayRequestBody, mandate: IntentMandate) => Promise<JudgeResult>;
  classify: Classifier;
}

/**
 * An enrichment layer (sponsor integration, fleet data). It runs in parallel with the core layers.
 * If it throws or times out, the request gets an info signal and its color is unchanged.
 */
export interface Enricher {
  name: string;
  layer: Layer;
  run: (input: EngineInput) => Promise<Signal[]> | Signal[];
}

export interface EngineInput {
  req: PayRequestBody;
  agent: Agent;
  mandate: IntentMandate | null;
  registry: RegistryMerchant[];
  recent: RecentActivity;
  config?: RiskConfig;
  deps?: Partial<EngineDeps>;
  enrichers?: Enricher[];
  /** Fleet-wide context for L6 (duplicates) and L7 (fleet). Omitted → those layers don't run. */
  fleet?: FleetContext;
}

function unavailable(layer: Layer, what: string, why: string): Signal {
  return {
    layer,
    code: "LAYER_UNAVAILABLE",
    severity: "medium",
    points: 0,
    message: `${what} unavailable (${why}). Failing closed: at least yellow.`,
  };
}

export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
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

interface LayerOut {
  signals: Signal[];
  /** A core check failed: the request can't be green. */
  failed: boolean;
}

/** Runs a core layer; any throw or timeout becomes a LAYER_UNAVAILABLE signal (fail closed). */
async function coreLayer(
  layer: Layer,
  what: string,
  cfg: RiskConfig,
  fn: () => Promise<Signal[]> | Signal[],
): Promise<LayerOut> {
  try {
    // small grace over the LLM timeout so the inner abort fires first
    const signals = await withTimeout(Promise.resolve().then(fn), cfg.llm.timeoutMs + 500);
    return { signals, failed: false };
  } catch (e) {
    return { signals: [unavailable(layer, what, errMsg(e))], failed: true };
  }
}

/**
 * No double counting: signals in one RISK_CONFIG.overlapGroups group (vector similarity, fleet
 * memory, web reputation) report the same evidence from different sources, so only the highest
 * counts. The others stay as evidence with points 0 and a note; their severity (e.g. a critical
 * fleet-memory match) is unchanged.
 */
export function applyOverlap(signals: Signal[], cfg: RiskConfig): Signal[] {
  const out = [...signals];
  for (const group of cfg.overlapGroups ?? []) {
    const idx = out.map((s, i) => [s, i] as const).filter(([s]) => group.includes(s.code) && s.points > 0);
    if (idx.length < 2) continue;
    const [top] = [...idx].sort((a, b) => b[0].points - a[0].points);
    for (const [s, i] of idx) {
      if (i === top[1]) continue;
      out[i] = {
        ...s,
        points: 0,
        message: `${s.message} (Would be +${s.points}; not added: overlaps with ${top[0].code} +${top[0].points}, only the highest of ${group.join(" / ")} counts.)`,
      };
    }
  }
  return out;
}

/** Score → color, given the agent's reputation. L0 hits and critical signals are always red. */
export function colorFor(
  signals: Signal[],
  reputation: number,
  cfg: RiskConfig,
  coreFailed = false,
): { score: number; color: Color; yellowAt: number; redAt: number; critical: boolean } {
  const score = Math.min(100, applyOverlap(signals, cfg).reduce((s, x) => s + Math.max(0, x.points), 0));
  const yellowAt = yellowThreshold(reputation, cfg);
  const redAt = cfg.thresholds.red;
  const critical = signals.some((s) => s.severity === "critical");
  const l0 = signals.some((s) => s.layer === "L0");
  let color: Color = critical || l0 || score >= redAt ? "red" : score >= yellowAt ? "yellow" : "green";
  if (coreFailed && color === "green") color = "yellow";
  return { score, color, yellowAt, redAt, critical };
}

export async function evaluate(input: EngineInput): Promise<RiskResult> {
  const { req, agent, mandate, registry, recent } = input;
  const cfg = input.config ?? (RISK_CONFIG as RiskConfig);
  const judge = input.deps?.judge ?? llmJudge;
  const classify = input.deps?.classify ?? classifyInjection;
  const suspiciousMerchant = isSuspiciousMerchant(req.merchant.domain, registry);
  let provenance: ProvenanceEntry[] | undefined;

  // Every layer runs, so the dashboard always shows the full "why".
  const layers: Promise<LayerOut>[] = [
    coreLayer("L0", "Policy check", cfg, () => runL0(req, agent, mandate, new Date(), cfg)),
    coreLayer("L2", "Merchant check", cfg, () => runL2(req, agent, registry, cfg)),
    l3Layer(req, mandate, suspiciousMerchant, cfg, classify, (p) => (provenance = p)),
    coreLayer("L4", "Behavior check", cfg, () => runL4(req, agent, recent, cfg)),
  ];
  if (mandate) {
    layers.push(
      coreLayer("L1", "Intent Mandate check", cfg, () => runL1Deterministic(req, mandate, cfg)),
      judgeLayer(req, mandate, cfg, judge),
    );
  }

  if (input.fleet) {
    const fleet = input.fleet;
    layers.push(coreLayer("L6", "Duplicate check", cfg, () => runL6(req, agent, mandate, fleet, cfg)));
    layers.push(coreLayer("L7", "Fleet check", cfg, () => runL7(req, agent, fleet, cfg, new Set(registry.map((m) => m._id)))));
  }
  for (const e of input.enrichers ?? []) layers.push(enrichLayer(e, input, cfg));

  const outs = await Promise.all(layers);
  const signals = applyOverlap(outs.flatMap((o) => o.signals), cfg);
  const coreFailed = outs.some((o) => o.failed);
  const c = colorFor(signals, agent.reputation, cfg, coreFailed);
  return { ...c, signals, coreFailed, provenance };
}

/** Enrichment: failure → info signal, never fails closed. */
async function enrichLayer(e: Enricher, input: EngineInput, cfg: RiskConfig): Promise<LayerOut> {
  try {
    const signals = await withTimeout(Promise.resolve().then(() => e.run(input)), cfg.integrations.timeoutMs + 1000);
    return { signals, failed: false };
  } catch (err) {
    return {
      signals: [
        { layer: e.layer, code: "ENRICHMENT_DEGRADED", severity: "info", points: 0, message: `${e.name} unavailable (${errMsg(err)}); color not affected.`, source: e.name },
      ],
      failed: false,
    };
  }
}

/** L1 judge; if it is down, unrelated cart lines fall back to the category rule (and the request fails closed). */
async function judgeLayer(
  req: PayRequestBody,
  mandate: IntentMandate,
  cfg: RiskConfig,
  judge: EngineDeps["judge"],
): Promise<LayerOut> {
  const out = await coreLayer("L1", "Intent Mandate judge (LLM)", cfg, async () => judgeSignals(await judge(req, mandate), cfg, req));
  if (out.failed) out.signals.push(...unrelatedByRules(req, mandate, cfg));
  return out;
}

/** L3 keeps its partial signals (e.g. regex hits) when the classifier is down, and fails closed. */
async function l3Layer(
  req: PayRequestBody,
  mandate: IntentMandate | null,
  suspiciousMerchant: boolean,
  cfg: RiskConfig,
  classify: Classifier,
  onProvenance: (p: ProvenanceEntry[]) => void,
): Promise<LayerOut> {
  let failedWhy: string | null = null;
  const out = await coreLayer("L3", "Manipulation check", cfg, async () => {
    const r = await runL3(req, { suspiciousMerchant, cfg, classify, mandate });
    failedWhy = r.unavailable;
    onProvenance(r.provenance);
    return r.unavailable ? [...r.signals, unavailable("L3", "Injection classifier", r.unavailable)] : r.signals;
  });
  return { signals: out.signals, failed: out.failed || failedWhy !== null };
}
