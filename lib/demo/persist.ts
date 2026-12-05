/** Client-side persistence for demo BO fleet (survives refresh while the tab/origin lasts). */

import {
  INITIAL_AGENTS,
  SEED_PURCHASES,
  USER_CONNECTORS,
  type FleetAgent,
  type Purchase,
  type UserConnector,
} from "@/lib/demo/fleet";

/**
 * Bump when demo seed agents/lanes change so refresh picks up new INITIAL_AGENTS.
 * Also clears older keys so stale sparse fleets cannot linger under a prior version.
 */
const SEED_VERSION = 6;
const KEY = `leash-bo-demo-v${SEED_VERSION}`;
const LEGACY_KEYS = ["leash-bo-demo-v1", "leash-bo-demo-v2", "leash-bo-demo-v3", "leash-bo-demo-v4", "leash-bo-demo-v5"];

export type BoPersisted = {
  seedVersion: number;
  agents: FleetAgent[];
  purchases: Purchase[];
  connectors: UserConnector[];
  spendToday: number;
};

function clearLegacy() {
  for (const k of LEGACY_KEYS) {
    try {
      window.localStorage.removeItem(k);
    } catch {
      /* ignore */
    }
  }
}

/** Drop persisted fleet if it is missing seed agents (stale sparse map). */
function agentsLookCurrent(agents: FleetAgent[]) {
  if (agents.length < INITIAL_AGENTS.length) return false;
  const have = new Set(agents.map((a) => a.id));
  return INITIAL_AGENTS.every((a) => have.has(a.id));
}

export function loadBoPersisted(): BoPersisted | null {
  if (typeof window === "undefined") return null;
  try {
    clearLegacy();
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BoPersisted>;
    if (!Array.isArray(parsed.agents) || !parsed.agents.length) return null;
    if (parsed.seedVersion !== SEED_VERSION || !agentsLookCurrent(parsed.agents)) {
      // Stale or partial fleet: fall back to seed so hub/lanes/live scan stay aligned
      return null;
    }
    return {
      seedVersion: SEED_VERSION,
      agents: parsed.agents,
      purchases: Array.isArray(parsed.purchases) ? parsed.purchases : SEED_PURCHASES,
      connectors: Array.isArray(parsed.connectors) ? parsed.connectors : USER_CONNECTORS,
      spendToday: typeof parsed.spendToday === "number" ? parsed.spendToday : 0,
    };
  } catch {
    return null;
  }
}

export function saveBoPersisted(data: Omit<BoPersisted, "seedVersion"> | BoPersisted) {
  if (typeof window === "undefined") return;
  try {
    const payload: BoPersisted = {
      seedVersion: SEED_VERSION,
      agents: data.agents,
      purchases: data.purchases,
      connectors: data.connectors,
      spendToday: data.spendToday,
    };
    window.localStorage.setItem(KEY, JSON.stringify(payload));
  } catch {
    // quota / private mode: ignore
  }
}

export function defaultBoPersisted(): BoPersisted {
  return {
    seedVersion: SEED_VERSION,
    agents: INITIAL_AGENTS,
    purchases: SEED_PURCHASES,
    connectors: USER_CONNECTORS,
    spendToday: 0,
  };
}
