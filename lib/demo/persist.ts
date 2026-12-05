/** Client-side persistence for demo BO fleet (survives refresh while the tab/origin lasts). */

import {
  INITIAL_AGENTS,
  SEED_PURCHASES,
  USER_CONNECTORS,
  type FleetAgent,
  type Purchase,
  type UserConnector,
} from "@/lib/demo/fleet";

/** Bump when demo seed agents/lanes change so refresh picks up new INITIAL_AGENTS. */
const KEY = "leash-bo-demo-v2";

export type BoPersisted = {
  agents: FleetAgent[];
  purchases: Purchase[];
  connectors: UserConnector[];
  spendToday: number;
};

export function loadBoPersisted(): BoPersisted | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BoPersisted>;
    if (!Array.isArray(parsed.agents) || !parsed.agents.length) return null;
    return {
      agents: parsed.agents,
      purchases: Array.isArray(parsed.purchases) ? parsed.purchases : SEED_PURCHASES,
      connectors: Array.isArray(parsed.connectors) ? parsed.connectors : USER_CONNECTORS,
      spendToday: typeof parsed.spendToday === "number" ? parsed.spendToday : 1680,
    };
  } catch {
    return null;
  }
}

export function saveBoPersisted(data: BoPersisted) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // quota / private mode: ignore
  }
}

export function defaultBoPersisted(): BoPersisted {
  return {
    agents: INITIAL_AGENTS,
    purchases: SEED_PURCHASES,
    connectors: USER_CONNECTORS,
    spendToday: 1680,
  };
}
