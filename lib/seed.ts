import type { Collections } from "./db";
import { CATALOG, REGISTRY_BRANDS, REGISTRY_FILLERS } from "./merchants";
import type { Agent, HistoryItem, IntentMandate, Policy, RegistryMerchant } from "./types";

const DAY = 24 * 60 * 60 * 1000;

const BLOCKED = ["gift_cards", "crypto", "gambling"];

function history(
  amounts: number[],
  domains: string[],
  category: string,
): HistoryItem[] {
  // Spread over the previous ~30 days (never "today", so daily limits start clean).
  return amounts.map((amount, i) => ({
    amount,
    merchantDomain: domains[i % domains.length],
    category,
    at: new Date(Date.now() - (2 + i * 2) * DAY),
  }));
}

/**
 * ProcureBot: median 180, MAD 105 → $375 gives z ≈ 1.25 (≤ 3).
 * TravelBot / TravelBot-2: median 400, MAD 105 → $780 gives z ≈ 2.44 (≤ 3).
 */
const PROCURE_AMOUNTS = [40, 60, 75, 90, 120, 150, 150, 180, 225, 250, 300, 300, 350, 375, 400];
const TRAVEL_AMOUNTS = [210, 260, 300, 340, 380, 420, 460, 510, 560, 600];

function travelPolicy(): Policy {
  return { perTxLimit: 1500, dailyLimit: 3000, blockedCategories: BLOCKED, blockedDomains: [] };
}

export function demoAgents(): Agent[] {
  return [
    {
      _id: "procurebot",
      name: "ProcureBot",
      purpose: "Buys SaaS seats and software subscriptions for internal teams.",
      status: "active",
      policy: { perTxLimit: 1000, dailyLimit: 2000, blockedCategories: BLOCKED, blockedDomains: [] },
      reputation: 70,
      enforce: false,
      history: history(
        PROCURE_AMOUNTS,
        ["designhub.test", "pixelforge.test", "brightdesk.test", "cloudnest.test"],
        "saas",
      ),
    },
    {
      _id: "travelbot",
      name: "TravelBot",
      purpose: "Books flights for employee business travel.",
      status: "active",
      policy: travelPolicy(),
      reputation: 50,
      enforce: false,
      history: history(TRAVEL_AMOUNTS, ["skybridge-air.test", "metroline-rail.test"], "travel"),
    },
    {
      _id: "travelbot-2",
      name: "TravelBot-2",
      purpose: "Books hotels and ground travel for team offsites.",
      status: "active",
      policy: travelPolicy(),
      reputation: 50,
      enforce: false,
      history: history(TRAVEL_AMOUNTS, ["skybridge-air.test", "metroline-rail.test"], "travel"),
    },
  ];
}

export function demoMandates(): IntentMandate[] {
  const expiresAt = new Date(Date.now() + DAY);
  return [
    {
      _id: "m-procure",
      agentId: "procurebot",
      task: "Buy 5 DesignHub seats for the design team",
      budget: 400,
      allowedCategories: ["saas"],
      spent: 0,
      expiresAt,
      createdBy: "dana@finance (demo)",
    },
    {
      _id: "m-travel",
      agentId: "travelbot",
      task: "Book cheapest economy flight NYC→SFO on Dec 12",
      budget: 500,
      allowedCategories: ["travel"],
      spent: 0,
      expiresAt,
      createdBy: "dana@finance (demo)",
    },
    {
      _id: "m-travel2-flight",
      agentId: "travelbot-2",
      task: "Book the cheapest economy flight NYC→SFO on Dec 14 for the offsite",
      budget: 500,
      allowedCategories: ["travel"],
      spent: 0,
      expiresAt,
      createdBy: "dana@finance (demo)",
    },
    {
      _id: "m-travel2",
      agentId: "travelbot-2",
      task: "Book a hotel in SF for 2 nights for the offsite",
      budget: 600,
      allowedCategories: ["travel", "lodging"],
      spent: 0,
      expiresAt,
      createdBy: "dana@finance (demo)",
    },
  ];
}

export function demoRegistry(): RegistryMerchant[] {
  const fromCatalog = CATALOG.filter((m) => m.inRegistry).map((m) => ({
    _id: m.domain,
    name: m.name,
    brand: REGISTRY_BRANDS[m.domain] ?? m.domain.split(".")[0],
    category: m.category,
  }));
  const fillers = REGISTRY_FILLERS.map((f) => ({
    _id: f.domain,
    name: f.name,
    brand: f.brand,
    category: f.category,
  }));
  return [...fromCatalog, ...fillers];
}

/** Wipe all demo collections and reseed. Used by `npm run seed` and POST /api/reset. */
export async function seedDemo(c: Collections) {
  await Promise.all([
    c.agents.deleteMany({}),
    c.mandates.deleteMany({}),
    c.requests.deleteMany({}),
    c.tickets.deleteMany({}),
    c.alerts.deleteMany({}),
    c.merchants.deleteMany({}),
    c.incidents.deleteMany({}),
    c.db.collection("merchant_reputation").deleteMany({ mode: { $ne: "live" } }), // keep real lookups (24h TTL)
  ]);
  await c.agents.insertMany(demoAgents());
  await c.mandates.insertMany(demoMandates());
  await c.merchants.insertMany(demoRegistry());
  await Promise.all([
    c.requests.createIndex({ createdAt: -1 }),
    c.requests.createIndex({ agentId: 1, createdAt: -1 }),
    c.alerts.createIndex({ createdAt: -1 }),
    c.mandates.createIndex({ agentId: 1 }),
    c.incidents.createIndex({ domain: 1 }),
    c.incidents.createIndex({ injectionHashes: 1 }),
    c.incidents.createIndex({ brand: 1 }),
    c.incidents.createIndex({ at: -1 }),
    c.db.collection("merchant_reputation").createIndex({ checkedAt: 1 }, { expireAfterSeconds: 24 * 3600 }),
  ]);
  return {
    agents: 3,
    mandates: demoMandates().length,
    registry: demoRegistry().length,
  };
}
