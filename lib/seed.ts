import type { Collections } from "./db";
import { appendAudit } from "./governance/audit-log";
import { createRegularIndexes, ensureVectorIndex } from "./indexes";
import { waitForVectorSearch } from "./scam-pages";
import { loadThreatLibrary } from "./threat-library";
import { CATALOG, REGISTRY_BRANDS, REGISTRY_FILLERS } from "./merchants";
import type { Agent, HistoryItem, IntentMandate, Policy, RegistryMerchant } from "./types";
import type { Department, Subscription } from "./risk/fleet-context";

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
const OPS_AMOUNTS = [80, 120, 150, 200, 250, 300, 350, 400];
const TRAVEL_AMOUNTS = [210, 260, 300, 340, 380, 420, 460, 510, 560, 600];

function travelPolicy(): Policy {
  return { perTxLimit: 1500, dailyLimit: 3000, blockedCategories: BLOCKED, blockedDomains: [] };
}

export function demoAgents(): Agent[] {
  return [
    {
      _id: "procurebot",
      name: "ProcureBot",
      departmentId: "it",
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
      departmentId: "travel",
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
      departmentId: "travel",
      purpose: "Books hotels and ground travel for team offsites.",
      status: "active",
      policy: travelPolicy(),
      reputation: 50,
      enforce: false,
      history: history(TRAVEL_AMOUNTS, ["skybridge-air.test", "metroline-rail.test"], "travel"),
    },
    {
      _id: "opsbot",
      name: "OpsBot",
      departmentId: "ops",
      purpose: "Buys office furniture and supplies for Operations.",
      status: "active",
      enforce: false,
      policy: { perTxLimit: 1000, dailyLimit: 2000, blockedCategories: BLOCKED, blockedDomains: [] },
      reputation: 50,
      history: history(OPS_AMOUNTS, ["inkwell-supply.test"], "office"),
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
      _id: "m-procure-desks",
      agentId: "procurebot",
      task: "Buy standing desks for the new Berlin office",
      budget: 600,
      allowedCategories: ["office"],
      spent: 0,
      expiresAt,
      createdBy: "dana@finance (demo)",
    },
    {
      _id: "m-ops-desks",
      agentId: "opsbot",
      task: "Buy standing desks for the new Berlin office",
      budget: 600,
      allowedCategories: ["office"],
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

/** Departments with a monthly budget (DEPARTMENT_BUDGET). priorSpendThisMonth = spend booked before the demo. */
export function demoDepartments(): Department[] {
  return [
    { _id: "it", name: "IT & Software", monthlyBudget: 8000, priorSpendThisMonth: 3200 },
    { _id: "travel", name: "Travel & Events", monthlyBudget: 12000, priorSpendThisMonth: 6500 },
    { _id: "ops", name: "Operations", monthlyBudget: 2500, priorSpendThisMonth: 1200 },
  ];
}

/** Subscriptions / licenses the company already owns (ALREADY_OWNED). All fictional. */
export function demoSubscriptions(): Subscription[] {
  const renews = (days: number) => new Date(Date.now() + days * DAY);
  return [
    { _id: "sub-pixelforge", vendor: "PixelForge", domain: "pixelforge.test", product: "PixelForge Pro license", seats: 20, departmentId: "it", renewsAt: renews(120) },
    { _id: "sub-brightdesk", vendor: "BrightDesk", domain: "brightdesk.test", product: "BrightDesk helpdesk agent seat", seats: 12, departmentId: "it", renewsAt: renews(45) },
    { _id: "sub-cloudnest", vendor: "CloudNest", domain: "cloudnest.test", product: "CloudNest storage 5 TB plan", departmentId: "it", renewsAt: renews(200) },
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

/**
 * Reset, in order: indexes → day-1 threat library (cached embeddings) → wait until vector search
 * is queryable → wipe + seed agents, mandates and the rest. Used by `npm run seed` and POST /api/reset.
 */
export async function seedDemo(c: Collections) {
  await createRegularIndexes(c);
  const vectorIndex = await ensureVectorIndex(c, true).catch((e) => `unavailable: ${e instanceof Error ? e.message : e}`);
  await c.db.collection("scam_pages").deleteMany({ builtIn: { $ne: true } }); // learned incidents only
  const threatLibrary = await loadThreatLibrary(c);
  const vectorSearch = await waitForVectorSearch(c).catch((e) => ({ error: String(e) }));

  await Promise.all([
    c.agents.deleteMany({}),
    c.mandates.deleteMany({}),
    c.requests.deleteMany({}),
    c.tickets.deleteMany({}),
    c.alerts.deleteMany({}),
    c.merchants.deleteMany({}),
    c.incidents.deleteMany({}),
    c.db.collection("merchant_reputation").deleteMany({ mode: { $ne: "live" } }), // keep real lookups (24h TTL)
    c.db.collection("subscriptions").deleteMany({}),
    c.db.collection("merchant_status").deleteMany({}),
    c.db.collection("departments").deleteMany({}),
    c.db.collection("settings").deleteMany({ _id: "risk_config" as never }),
    c.db.collection("policy_proposals").deleteMany({}),
    c.db.collection("audit_log").deleteMany({}),
  ]);
  await c.agents.insertMany(demoAgents());
  await c.mandates.insertMany(demoMandates());
  await c.merchants.insertMany(demoRegistry());
  await c.db.collection<Subscription>("subscriptions").insertMany(demoSubscriptions());
  await c.db.collection<Department>("departments").insertMany(demoDepartments());
  await appendAudit(c, { type: "demo.reset", actor: "dashboard", data: { agents: demoAgents().map((a) => a._id) } });

  return {
    agents: demoAgents().length,
    mandates: demoMandates().length,
    registry: demoRegistry().length,
    subscriptions: demoSubscriptions().length,
    departments: demoDepartments().length,
    vectorIndex,
    vectorSearch,
    threatLibrary,
  };
}
