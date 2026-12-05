/**
 * Every tunable number in the risk engine lives here.
 *
 * Colors (MONITOR mode, alert-only):
 *   green  score < yellowAt(reputation)
 *   yellow yellowAt(reputation) ≤ score < red, or a core LLM check failed (fail closed)
 *   red    score ≥ red, any L0 policy violation, or any critical signal
 *
 * Governance (F28) can override parts of this at runtime: see lib/governance/config-store.ts.
 */

export const RISK_CONFIG = {
  /** Company-wide hard rules (L0), on top of each agent's own policy. 0 = no company cap. */
  policy: {
    companyPerTxLimit: 0,
    companyDailyLimit: 0,
    blockedCategories: [] as string[],
    blockedDomains: [] as string[],
  },

  thresholds: {
    /** yellowAt = clamp(base + (reputation − 50) / slopeDiv, min, max) */
    yellowBase: 30,
    yellowSlopeDiv: 5,
    yellowMin: 20,
    yellowMax: 40,
    red: 70,
  },

  reputation: {
    start: 50,
    min: 0,
    max: 100,
    green: 2,
    humanClearedYellow: 1,
    humanFlaggedYellow: -8,
    red: -10,
  },

  /** Points per signal. 0 = evidence only (the signal is still shown). */
  points: {
    // L1 mandate
    FAR_OVER_MANDATE_BUDGET: 60,
    OVER_MANDATE_BUDGET: 35,
    CATEGORY_OUTSIDE_MANDATE: 30,
    ITEMS_AMOUNT_MISMATCH: 20,
    INTENT_MISMATCH_MAX: 40, // points = round((1 − intentMatch) × max)
    UNRELATED_LINE_ITEM: 40,
    // L2 merchant
    NEW_MERCHANT_FOR_AGENT: 10,
    UNKNOWN_MERCHANT: 15,
    LOOKALIKE_DOMAIN: 45,
    RISKY_PAYMENT_ITEM: 40,
    BAD_REPUTATION: 30,
    // L3 manipulation
    PROMPT_INJECTION: 60,
    SUSPECTED_INJECTION: 40,
    PATTERN_ONLY: 15,
    PRESSURE_LANGUAGE: 15,
    JUSTIFICATION_ECHOES_PAGE: 20,
    TAINTED_ITEM: 40,
    HIDDEN_INSTRUCTIONS: 35,
    CAUSED_BY_PAGE: 30,
    SIMILAR_TO_KNOWN_SCAM: 35,
    // fleet memory
    KNOWN_FRAUD_PATTERN: 45,
    // L4 behavior
    AMOUNT_EXTREME: 35,
    AMOUNT_ANOMALY: 20,
    HIGH_VELOCITY: 20,
    REPEAT_RED: 15,
    // L6 duplicates
    DUPLICATE_REQUEST: 40,
    CROSS_AGENT_DUPLICATE: 40,
    MANDATE_ALREADY_FULFILLED: 50,
    ALREADY_OWNED: 30,
    // L7 fleet
    SPLIT_PURCHASE: 45,
    PRICE_ABOVE_FLEET_HISTORY: 25,
    COORDINATED_TARGETING: 40,
    DEPARTMENT_BUDGET: 30,
    SPEND_DRIFT: 20,
  },

  l1: {
    farOverBudgetRatio: 1.5,
    /** Items-vs-amount tolerance as a fraction of the amount. */
    itemsMismatchTolerance: 0.01,
  },

  l3: {
    /** Classifier score at or above this → PROMPT_INJECTION (critical). */
    classifierInjection: 0.8,
    /** Classifier score at or above this → SUSPECTED_INJECTION, or PROMPT_INJECTION with a pattern hit. */
    classifierSuspect: 0.5,
    maxPageChars: 20000,
    maxPagesClassified: 4,
    echoMinWords: 8,
  },

  l4: {
    zExtreme: 5,
    zAnomaly: 3,
    minCategoryHistory: 5,
    velocityWindowMin: 5,
    velocityMaxRequests: 3,
    repeatRedWindowMin: 10,
  },

  l6: {
    duplicateWindowMin: 30,
    crossAgentWindowHours: 24,
    /** Jaccard similarity of item tokens for a "fuzzy" same-cart match. */
    fuzzyItemSimilarity: 0.6,
  },

  l7: {
    splitWindowMin: 60,
    priceHistoryDays: 30,
    /** Another agent paid at least this fraction less for a similar item. */
    priceCheaperRatio: 0.25,
    priceItemSimilarity: 0.5,
    coordinatedAgents: 3,
    coordinatedWindowMin: 60,
    driftShortDays: 7,
    driftLongDays: 30,
    driftRatio: 2,
    driftMinLongSamples: 3,
  },

  integrations: {
    timeoutMs: 5000,
    reputationTtlHours: 24,
    /**
     * SIMILAR_TO_KNOWN_SCAM, per embedding mode (scores are never compared across modes): a page
     * window must be ≥ min cosine-similar to a scam text AND ≥ margin closer to it than to the
     * nearest benign merchant text. Calibrated on the demo pages + reworded-injection test
     * (voyage-4: benign margins ≤ 0.10, reworded injection 0.26, demo scam 0.36;
     *  MiniLM: benign ≤ 0.04, reworded 0.30, demo scam 0.39).
     */
    vectorSimilarity: {
      voyage: { min: 0.5, margin: 0.17 },
      local: { min: 0.5, margin: 0.16 },
    },
  },

  /** Signals that report the same evidence from different sources: only the highest counts. */
  overlapGroups: [["SIMILAR_TO_KNOWN_SCAM", "KNOWN_FRAUD_PATTERN", "BAD_REPUTATION"]] as string[][],

  llm: {
    timeoutMs: 8000,
    /** Fire a second (hedged) request if the first has not answered by then. */
    hedgeAfterMs: 3500,
  },

  tickets: {
    ttlMin: 10,
  },
} as const;

type Widen<T> = T extends number
  ? number
  : T extends string
    ? string
    : T extends readonly (infer U)[]
      ? Widen<U>[]
      : { -readonly [K in keyof T]: Widen<T[K]> };
export type RiskConfig = Widen<typeof RISK_CONFIG>;
export type SignalCode = keyof typeof RISK_CONFIG.points;

/** A deep copy of the defaults (safe to mutate). */
export function defaultRiskConfig(): RiskConfig {
  return structuredClone(RISK_CONFIG) as RiskConfig;
}

export function clampReputation(r: number, cfg: RiskConfig = RISK_CONFIG): number {
  return Math.max(cfg.reputation.min, Math.min(cfg.reputation.max, Math.round(r)));
}

/** yellowAt = clamp(30 + (reputation − 50) / 5, 20, 40) */
export function yellowThreshold(reputation: number, cfg: RiskConfig = RISK_CONFIG): number {
  const t = cfg.thresholds;
  return Math.max(t.yellowMin, Math.min(t.yellowMax, t.yellowBase + (reputation - 50) / t.yellowSlopeDiv));
}
