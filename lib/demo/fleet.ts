/** Company → department → agent demo world for the game map. */

export type DeptId = "marketing" | "hr" | "finance" | "ops" | "it";

export type ChannelKind =
  | "meta-ads"
  | "instagram-ads"
  | "linkedin-ads"
  | "google-ads"
  | "greenhouse"
  | "workday"
  | "billcom"
  | "concur"
  | "expedia"
  | "aws"
  | "notion-saas"
  | "hubspot";

export type AgentPlatform = "claude" | "chatgpt" | "grok" | "muse";

export const AGENT_PLATFORMS: AgentPlatform[] = ["claude", "chatgpt", "grok", "muse"];

export const PLATFORM_LABEL: Record<AgentPlatform, string> = {
  claude: "Claude",
  chatgpt: "ChatGPT",
  grok: "Grok",
  muse: "Meta Muse",
};

/** Default spend channel when adding an agent into a department */
export const DEPT_DEFAULT_CHANNEL: Record<DeptId, ChannelKind> = {
  marketing: "meta-ads",
  hr: "greenhouse",
  finance: "billcom",
  ops: "expedia",
  it: "aws",
};

export type ProtectionHardness = "watch" | "guard" | "lock";

export type ProtectionSettings = {
  budget: number;
  dailyCap: number;
  /** How many days this mandate runs */
  periodDays: number;
  /** ISO date YYYY-MM-DD */
  endDate: string;
  flagThresholdPct: number;
  requireReviewAbove: number;
  hardness: ProtectionHardness;
};

export type SpendFlag = {
  id: string;
  at: string;
  label: string;
  severity: "info" | "warn" | "critical";
};

export type DeptInfo = {
  id: DeptId;
  name: string;
  color: string;
  blurb: string;
  x: number;
  y: number;
};

export type FleetAgent = {
  id: string;
  name: string;
  deptId: DeptId;
  channel: ChannelKind;
  platform: AgentPlatform;
  budget: number;
  spent: number;
  protected: boolean;
  status: "active" | "frozen" | "idle";
  x: number;
  y: number;
  beId?: string;
  tickRate: number;
  settings: ProtectionSettings;
  recentFlags: SpendFlag[];
};

/** @deprecated prefer FleetAgent; kept for gradual migrate */
export type FleetNode = FleetAgent & { dept: string; kind: "payment" | "hub" };

export type Purchase = {
  id: string;
  agentId: string;
  merchant: string;
  amount: number;
  status: "approved" | "held" | "declined";
  at: number; // ms epoch for client tick
  /** Set when the row came from the real risk engine (/api/feed), not the demo tick. */
  live?: {
    requestId: string;
    beAgentId: string;
    score: number;
    color: "green" | "yellow" | "red";
    /** Backend status: passed | attention | cleared | flagged | blocked */
    beStatus: string;
    /** Top signals, highest points first (plain English). */
    reasons: string[];
    codes: string[];
    cart: string;
  };
};

export const COMPANY = {
  name: "Acme Commerce",
  tagline: "AI agents that buy. Leash decides if they can",
};

export const DEPTS: DeptInfo[] = [
  {
    id: "marketing",
    name: "Marketing",
    color: "#1f45e6",
    blurb: "Ads, campaigns, growth tools",
    x: 22,
    y: 38,
  },
  {
    id: "hr",
    name: "HR",
    color: "#7c3aed",
    blurb: "Hiring seats & people ops",
    x: 78,
    y: 38,
  },
  {
    id: "finance",
    name: "Finance",
    color: "#0f9f6e",
    blurb: "AP, vendors, reimbursements",
    x: 50,
    y: 58,
  },
  {
    id: "ops",
    name: "Ops",
    color: "#d97706",
    blurb: "Travel, logistics, facilities",
    x: 28,
    y: 78,
  },
  {
    id: "it",
    name: "IT",
    color: "#0ea5e9",
    blurb: "Cloud & SaaS subscriptions",
    x: 72,
    y: 78,
  },
];

export const DEPT_COLOR: Record<DeptId, string> = Object.fromEntries(
  DEPTS.map((d) => [d.id, d.color]),
) as Record<DeptId, string>;

function endInDays(days: number) {
  const d = new Date(Date.UTC(2026, 2, 31)); // fixed demo end, stable for SSR
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const defaultSettings = (budget: number, dailyCap: number, review: number, days = 30): ProtectionSettings => ({
  budget,
  dailyCap,
  periodDays: days,
  endDate: endInDays(days),
  flagThresholdPct: 75,
  requireReviewAbove: review,
  hardness: "guard",
});

type AgentSeed = {
  id: string;
  name: string;
  deptId: DeptId;
  channel: ChannelKind;
  platform: AgentPlatform;
  budget: number;
  spent: number;
  protected: boolean;
  status?: FleetAgent["status"];
  x: number;
  y: number;
  beId?: string;
  tickRate: number;
  dailyCap?: number;
  review?: number;
  flags?: SpendFlag[];
};

function agent(s: AgentSeed): FleetAgent {
  const daily = s.dailyCap ?? Math.round(s.budget / 5);
  const review = s.review ?? Math.round(s.budget / 15);
  return {
    id: s.id,
    name: s.name,
    deptId: s.deptId,
    channel: s.channel,
    platform: s.platform,
    budget: s.budget,
    spent: s.spent,
    protected: s.protected,
    status: s.status ?? (s.protected ? "active" : "idle"),
    x: s.x,
    y: s.y,
    beId: s.beId,
    tickRate: s.tickRate,
    settings: defaultSettings(s.budget, daily, review),
    recentFlags: s.flags ?? [],
  };
}

/** Dense demo fleet: 2–3 agents per Marketing lane; other depts filled similarly. */
export const INITIAL_AGENTS: FleetAgent[] = [
  // Marketing / Meta
  agent({
    id: "meta-buyer",
    name: "Meta Ads Buyer",
    deptId: "marketing",
    channel: "meta-ads",
    platform: "claude",
    budget: 12000,
    spent: 4820,
    protected: true,
    x: 28,
    y: 42,
    beId: "procurebot",
    tickRate: 1.2,
    dailyCap: 2500,
    review: 800,
    flags: [
      { id: "f1", at: "Today 11:42", label: "Unusual CPC spike on lookalike set", severity: "warn" },
      { id: "f2", at: "Yesterday", label: "New domain invoice flagged", severity: "info" },
    ],
  }),
  agent({
    id: "meta-lookalike",
    name: "Lookalike Pilot",
    deptId: "marketing",
    channel: "meta-ads",
    platform: "chatgpt",
    budget: 7500,
    spent: 2910,
    protected: false,
    x: 30,
    y: 48,
    tickRate: 0.9,
    dailyCap: 1600,
    review: 500,
    flags: [{ id: "f12", at: "Today 10:05", label: "Unprotected card pull refused", severity: "critical" }],
  }),
  agent({
    id: "meta-muse-creative",
    name: "Muse Creative Spender",
    deptId: "marketing",
    channel: "meta-ads",
    platform: "muse",
    budget: 5200,
    spent: 1640,
    protected: true,
    x: 26,
    y: 52,
    tickRate: 0.7,
    dailyCap: 1100,
    review: 400,
  }),
  // Marketing / Instagram
  agent({
    id: "ig-ads",
    name: "Instagram Ads Buyer",
    deptId: "marketing",
    channel: "instagram-ads",
    platform: "claude",
    budget: 5500,
    spent: 1890,
    protected: true,
    x: 40,
    y: 72,
    tickRate: 0.7,
    dailyCap: 900,
    review: 350,
    flags: [{ id: "f11", at: "Today 12:01", label: "Story ads CPC above target", severity: "warn" }],
  }),
  agent({
    id: "ig-reels",
    name: "Reels Booster",
    deptId: "marketing",
    channel: "instagram-ads",
    platform: "grok",
    budget: 4200,
    spent: 2380,
    protected: false,
    x: 42,
    y: 68,
    tickRate: 0.85,
    dailyCap: 800,
    review: 300,
  }),
  agent({
    id: "ig-stories",
    name: "Stories Reach Agent",
    deptId: "marketing",
    channel: "instagram-ads",
    platform: "muse",
    budget: 3800,
    spent: 1120,
    protected: true,
    x: 44,
    y: 74,
    tickRate: 0.55,
    dailyCap: 700,
    review: 250,
  }),
  // Marketing / LinkedIn
  agent({
    id: "li-ads",
    name: "LinkedIn Ads Runner",
    deptId: "marketing",
    channel: "linkedin-ads",
    platform: "chatgpt",
    budget: 6000,
    spent: 2105,
    protected: true,
    x: 55,
    y: 55,
    tickRate: 0.6,
    dailyCap: 1200,
    review: 500,
    flags: [{ id: "f3", at: "Mon", label: "Campaign over daily pacing", severity: "warn" }],
  }),
  agent({
    id: "li-leadgen",
    name: "Lead Gen Agent",
    deptId: "marketing",
    channel: "linkedin-ads",
    platform: "claude",
    budget: 4800,
    spent: 1720,
    protected: true,
    x: 58,
    y: 50,
    tickRate: 0.5,
    dailyCap: 900,
    review: 400,
  }),
  agent({
    id: "li-abm",
    name: "ABM Pipeline Buyer",
    deptId: "marketing",
    channel: "linkedin-ads",
    platform: "grok",
    budget: 7100,
    spent: 4050,
    protected: false,
    x: 52,
    y: 60,
    tickRate: 0.75,
    dailyCap: 1400,
    review: 550,
  }),
  // Marketing / Google Ads
  agent({
    id: "google-ads",
    name: "Google Ads Scout",
    deptId: "marketing",
    channel: "google-ads",
    platform: "grok",
    budget: 8000,
    spent: 3340,
    protected: false,
    x: 72,
    y: 38,
    tickRate: 0.8,
    dailyCap: 1800,
    review: 600,
    flags: [
      { id: "f4", at: "Today 09:10", label: "Unprotected spend attempt blocked at rail", severity: "critical" },
    ],
  }),
  agent({
    id: "google-brand",
    name: "Search Brand Guard",
    deptId: "marketing",
    channel: "google-ads",
    platform: "claude",
    budget: 6500,
    spent: 2210,
    protected: true,
    x: 70,
    y: 44,
    tickRate: 0.65,
    dailyCap: 1300,
    review: 450,
  }),
  agent({
    id: "google-pmax",
    name: "PMax Expansion Bot",
    deptId: "marketing",
    channel: "google-ads",
    platform: "chatgpt",
    budget: 9200,
    spent: 5680,
    protected: false,
    x: 74,
    y: 34,
    tickRate: 1.0,
    dailyCap: 2000,
    review: 700,
  }),
  // Marketing / HubSpot
  agent({
    id: "hubspot-ops",
    name: "HubSpot Seat Clerk",
    deptId: "marketing",
    channel: "hubspot",
    platform: "claude",
    budget: 2400,
    spent: 890,
    protected: true,
    x: 48,
    y: 80,
    tickRate: 0.3,
    dailyCap: 400,
    review: 200,
  }),
  agent({
    id: "hubspot-crm",
    name: "CRM Sync Agent",
    deptId: "marketing",
    channel: "hubspot",
    platform: "chatgpt",
    budget: 1800,
    spent: 640,
    protected: true,
    x: 50,
    y: 76,
    tickRate: 0.25,
    dailyCap: 300,
    review: 150,
  }),
  agent({
    id: "hubspot-lifecycle",
    name: "Lifecycle Email Buyer",
    deptId: "marketing",
    channel: "hubspot",
    platform: "muse",
    budget: 2100,
    spent: 1180,
    protected: false,
    x: 46,
    y: 84,
    tickRate: 0.35,
    dailyCap: 350,
    review: 175,
  }),
  // HR
  agent({
    id: "greenhouse",
    name: "Greenhouse Recruiter",
    deptId: "hr",
    channel: "greenhouse",
    platform: "chatgpt",
    budget: 4500,
    spent: 1260,
    protected: true,
    x: 35,
    y: 45,
    beId: "travelbot-2",
    tickRate: 0.5,
    dailyCap: 900,
    review: 400,
    flags: [{ id: "f5", at: "Tue", label: "Bulk seat purchase held for review", severity: "warn" }],
  }),
  agent({
    id: "greenhouse-sourcer",
    name: "Greenhouse Sourcer",
    deptId: "hr",
    channel: "greenhouse",
    platform: "claude",
    budget: 3200,
    spent: 980,
    protected: true,
    x: 38,
    y: 50,
    tickRate: 0.4,
    dailyCap: 600,
    review: 300,
  }),
  agent({
    id: "greenhouse-offers",
    name: "Offer Desk Agent",
    deptId: "hr",
    channel: "greenhouse",
    platform: "grok",
    budget: 5600,
    spent: 2410,
    protected: false,
    x: 32,
    y: 40,
    tickRate: 0.55,
  }),
  agent({
    id: "workday-hr",
    name: "Workday People Ops",
    deptId: "hr",
    channel: "workday",
    platform: "claude",
    budget: 3200,
    spent: 980,
    protected: true,
    x: 65,
    y: 58,
    tickRate: 0.4,
    dailyCap: 600,
    review: 300,
  }),
  agent({
    id: "workday-benefits",
    name: "Benefits Seat Agent",
    deptId: "hr",
    channel: "workday",
    platform: "chatgpt",
    budget: 4100,
    spent: 1520,
    protected: true,
    x: 68,
    y: 52,
    tickRate: 0.35,
  }),
  agent({
    id: "workday-onboard",
    name: "Onboarding Buyer",
    deptId: "hr",
    channel: "workday",
    platform: "muse",
    budget: 2800,
    spent: 740,
    protected: false,
    x: 62,
    y: 62,
    tickRate: 0.3,
  }),
  // Finance
  agent({
    id: "ap-clerk",
    name: "AP Payables Clerk",
    deptId: "finance",
    channel: "billcom",
    platform: "claude",
    budget: 25000,
    spent: 9100,
    protected: true,
    x: 40,
    y: 48,
    beId: "procurebot",
    tickRate: 1.4,
    dailyCap: 5000,
    review: 1500,
    flags: [
      { id: "f6", at: "Today 08:02", label: "Vendor domain mismatch vs NetSuite", severity: "critical" },
      { id: "f7", at: "Yesterday", label: "Invoice over mandate line", severity: "warn" },
    ],
  }),
  agent({
    id: "ap-vendor-scout",
    name: "Vendor Scout",
    deptId: "finance",
    channel: "billcom",
    platform: "chatgpt",
    budget: 12000,
    spent: 4380,
    protected: true,
    x: 44,
    y: 54,
    tickRate: 0.9,
    dailyCap: 2500,
    review: 900,
  }),
  agent({
    id: "ap-rush",
    name: "Rush Pay Agent",
    deptId: "finance",
    channel: "billcom",
    platform: "grok",
    budget: 8000,
    spent: 5120,
    protected: false,
    x: 36,
    y: 44,
    tickRate: 1.1,
  }),
  agent({
    id: "expense-bot",
    name: "Concur Expense Bot",
    deptId: "finance",
    channel: "concur",
    platform: "chatgpt",
    budget: 7000,
    spent: 2450,
    protected: true,
    x: 68,
    y: 62,
    tickRate: 0.7,
    dailyCap: 1500,
    review: 500,
  }),
  agent({
    id: "concur-te",
    name: "T&E Reviewer",
    deptId: "finance",
    channel: "concur",
    platform: "claude",
    budget: 5500,
    spent: 1890,
    protected: true,
    x: 70,
    y: 56,
    tickRate: 0.5,
  }),
  agent({
    id: "concur-card",
    name: "Card Match Agent",
    deptId: "finance",
    channel: "concur",
    platform: "muse",
    budget: 4300,
    spent: 2760,
    protected: false,
    x: 66,
    y: 66,
    tickRate: 0.6,
  }),
  // Ops
  agent({
    id: "travel-booker",
    name: "Expedia Travel Booker",
    deptId: "ops",
    channel: "expedia",
    platform: "grok",
    budget: 8000,
    spent: 2340,
    protected: false,
    x: 45,
    y: 50,
    beId: "travelbot",
    tickRate: 0.6,
    dailyCap: 2000,
    review: 700,
    flags: [
      { id: "f8", at: "Wed", label: "Hotel outside policy city", severity: "warn" },
      { id: "f9", at: "Today 07:55", label: "Unprotected: spend rail refused card", severity: "critical" },
    ],
  }),
  agent({
    id: "ops-hotel",
    name: "Fleet Hotel Booker",
    deptId: "ops",
    channel: "expedia",
    platform: "claude",
    budget: 6500,
    spent: 3120,
    protected: true,
    x: 48,
    y: 54,
    beId: "opsbot",
    tickRate: 0.55,
  }),
  agent({
    id: "ops-ground",
    name: "Ground Transport Agent",
    deptId: "ops",
    channel: "expedia",
    platform: "chatgpt",
    budget: 3200,
    spent: 980,
    protected: true,
    x: 42,
    y: 46,
    tickRate: 0.4,
  }),
  // IT
  agent({
    id: "aws-buyer",
    name: "AWS Cost Agent",
    deptId: "it",
    channel: "aws",
    platform: "claude",
    budget: 15000,
    spent: 6200,
    protected: true,
    x: 38,
    y: 48,
    tickRate: 1.0,
    dailyCap: 3000,
    review: 1000,
    flags: [{ id: "f10", at: "Today 10:20", label: "New region spend anomaly", severity: "warn" }],
  }),
  agent({
    id: "aws-spot",
    name: "Spot Fleet Hunter",
    deptId: "it",
    channel: "aws",
    platform: "grok",
    budget: 9000,
    spent: 4120,
    protected: true,
    x: 40,
    y: 52,
    tickRate: 0.85,
  }),
  agent({
    id: "aws-sandbox",
    name: "Sandbox Spender",
    deptId: "it",
    channel: "aws",
    platform: "chatgpt",
    budget: 4000,
    spent: 2680,
    protected: false,
    x: 36,
    y: 44,
    tickRate: 0.7,
  }),
  agent({
    id: "saas-buyer",
    name: "SaaS Renewal Agent",
    deptId: "it",
    channel: "notion-saas",
    platform: "chatgpt",
    budget: 5000,
    spent: 1875,
    protected: true,
    x: 66,
    y: 60,
    tickRate: 0.4,
    dailyCap: 800,
    review: 350,
  }),
  agent({
    id: "saas-auditor",
    name: "Seat Auditor",
    deptId: "it",
    channel: "notion-saas",
    platform: "claude",
    budget: 2800,
    spent: 920,
    protected: true,
    x: 68,
    y: 56,
    tickRate: 0.3,
  }),
  agent({
    id: "saas-trial",
    name: "Trial Upsell Agent",
    deptId: "it",
    channel: "notion-saas",
    platform: "muse",
    budget: 2200,
    spent: 1450,
    protected: false,
    x: 64,
    y: 64,
    tickRate: 0.35,
  }),
];

/** Hub-style nodes for legacy map code; company view uses DEPTS instead. */
export const INITIAL_FLEET: FleetNode[] = INITIAL_AGENTS.map((a) => ({
  ...a,
  dept: DEPTS.find((d) => d.id === a.deptId)?.name ?? a.deptId,
  kind: "payment" as const,
}));

/** Fixed epoch offsets so SSR/prerender stays deterministic (no Date.now()). */
const SEED_T0 = 1_735_000_000_000;

function P(
  id: string,
  agentId: string,
  merchant: string,
  amount: number,
  status: Purchase["status"],
  agoMs: number,
): Purchase {
  return { id, agentId, merchant, amount, status, at: SEED_T0 - agoMs };
}

/** Seed spend per agent; also powers Agent Detail when Mongo requests are empty. */
export const SEED_PURCHASES: Purchase[] = [
  // Marketing / Meta → Detail beId procurebot
  P("p1", "meta-buyer", "meta.com/ads", 420, "approved", 40_000),
  P("p1b", "meta-buyer", "facebook.com/business", 890, "approved", 95_000),
  P("p1c", "meta-buyer", "meta.com/ads", 215, "held", 140_000),
  P("p1d", "meta-buyer", "lookalike-cdn.net", 640, "declined", 200_000),
  // Instagram
  P("pig1", "ig-ads", "instagram.com/ads", 310, "approved", 55_000),
  P("pig2", "ig-ads", "instagram.com/ads", 180, "approved", 110_000),
  P("pig3", "ig-ads", "fb.me/boost", 95, "held", 160_000),
  // LinkedIn
  P("pli1", "li-ads", "linkedin.com/campaign", 275, "approved", 70_000),
  P("pli2", "li-ads", "linkedin.com/campaign", 440, "approved", 150_000),
  // Google Ads
  P("pg1", "google-ads", "ads.google.com", 520, "held", 45_000),
  P("pg2", "google-ads", "ads.google.com", 190, "approved", 130_000),
  // HubSpot
  P("ph1", "hubspot-ops", "hubspot.com", 99, "approved", 80_000),
  P("ph2", "hubspot-crm", "hubspot.com", 79, "approved", 95_000),
  P("ph3", "hubspot-lifecycle", "hubspot.com", 149, "held", 125_000),
  // Extra Marketing agents
  P("pml1", "meta-lookalike", "meta.com/ads", 380, "held", 50_000),
  P("pmm1", "meta-muse-creative", "meta.com/ads", 210, "approved", 85_000),
  P("pir1", "ig-reels", "instagram.com/ads", 260, "approved", 65_000),
  P("pis1", "ig-stories", "instagram.com/ads", 140, "approved", 120_000),
  P("pll1", "li-leadgen", "linkedin.com/campaign", 320, "approved", 75_000),
  P("pla1", "li-abm", "linkedin.com/campaign", 510, "held", 100_000),
  P("pgb1", "google-brand", "ads.google.com", 290, "approved", 55_000),
  P("pgp1", "google-pmax", "ads.google.com", 640, "held", 90_000),
  // Finance AP → Detail beId procurebot
  P("p2", "ap-clerk", "acme-supplies.biz", 1280, "held", 90_000),
  P("p2b", "ap-clerk", "bill.com", 406, "approved", 120_000),
  P("p2c", "ap-clerk", "vendor-ap.io", 268, "held", 160_000),
  P("p2d", "ap-clerk", "office-depot.com", 378, "approved", 210_000),
  P("p2e", "ap-clerk", "aws.amazon.com", 67, "approved", 250_000),
  // Concur
  P("pc1", "expense-bot", "concur.com", 142, "approved", 60_000),
  P("pc2", "expense-bot", "uber.com", 48, "approved", 100_000),
  P("pc3", "expense-bot", "delta.com", 612, "held", 180_000),
  // HR
  P("p4", "greenhouse", "greenhouse.io", 199, "approved", 180_000),
  P("p4b", "greenhouse", "greenhouse.io", 499, "approved", 240_000),
  P("pw1", "workday-hr", "workday.com", 320, "approved", 100_000),
  // Ops travel
  P("p5", "travel-booker", "giftcards-now.ru", 500, "declined", 220_000),
  P("p5b", "travel-booker", "expedia.com", 780, "held", 100_000),
  P("p5c", "travel-booker", "united.com", 340, "approved", 160_000),
  // IT
  P("p3", "aws-buyer", "aws.amazon.com", 310, "approved", 120_000),
  P("p3b", "aws-buyer", "aws.amazon.com", 890, "approved", 200_000),
  P("p3c", "aws-buyer", "aws.amazon.com", 1250, "held", 260_000),
  P("ps1", "saas-buyer", "notion.so", 120, "approved", 90_000),
  P("ps2", "saas-buyer", "figma.com", 180, "approved", 170_000),
];

export function purchasesForAgent(purchases: Purchase[], agentId: string) {
  return purchases.filter((p) => p.agentId === agentId).sort((a, b) => b.at - a.at);
}

/**
 * Which fleet agent shows the real engine's requests for each backend agent.
 * Backend agents come from lib/seed.ts; the demo scenarios in agents/scenarios.ts use them.
 */
export const BE_PRIMARY: Record<string, string> = {
  procurebot: "ap-clerk",
  travelbot: "travel-booker",
  "travelbot-2": "greenhouse",
  opsbot: "ops-hotel",
};

/** Map backend agent ids (procurebot, travelbot…) to demo fleet agent ids. */
export function fleetIdsForBeId(beId: string): string[] {
  return INITIAL_AGENTS.filter((a) => a.beId === beId).map((a) => a.id);
}

export function demoPurchasesForBeId(beId: string, purchases: Purchase[] = SEED_PURCHASES) {
  const ids = new Set(fleetIdsForBeId(beId));
  // Also accept exact fleet id if someone opens /agents/ap-clerk style later
  ids.add(beId);
  return purchases.filter((p) => ids.has(p.agentId)).sort((a, b) => b.at - a.at);
}

export type ConnectorKind =
  | "claude"
  | "chatgpt"
  | "grok"
  | "muse"
  | "meta-ads"
  | "instagram-ads"
  | "google-ads"
  | "linkedin-ads"
  | "gmail"
  | "outlook"
  | "slack"
  | "stripe"
  | "netsuite"
  | "quickbooks"
  | "ramp"
  | "notion";

export type ConnectorGroup =
  | "Agent platforms"
  | "Ad platforms"
  | "Alert rails"
  | "Money rails"
  | "Work systems";

export type UserConnector = {
  id: string;
  name: string;
  kind: ConnectorKind;
  group: ConnectorGroup;
  status: "connected" | "pending" | "off";
  protected: boolean;
  note: string;
  useCase: string;
};

export const USER_CONNECTORS: UserConnector[] = [
  {
    id: "claude",
    name: "Claude",
    kind: "claude",
    group: "Agent platforms",
    status: "connected",
    protected: true,
    note: "Company Claude agents ask Leash before they buy",
    useCase: "Central monitor for Anthropic-hosted spend agents: Meta Ads Buyer, AP Clerk, AWS Cost Agent.",
  },
  {
    id: "chatgpt",
    name: "ChatGPT",
    kind: "chatgpt",
    group: "Agent platforms",
    status: "connected",
    protected: true,
    note: "OpenAI agents route payment tools through Leash",
    useCase: "MCP bridge so ChatGPT agents (LinkedIn Ads, Greenhouse, SaaS renewals) cannot pull a card alone.",
  },
  {
    id: "grok",
    name: "Grok",
    kind: "grok",
    group: "Agent platforms",
    status: "connected",
    protected: true,
    note: "xAI agents join the same spend gate",
    useCase: "Grok travel & Google Ads agents on one Protected rail with Claude and ChatGPT.",
  },
  {
    id: "muse",
    name: "Meta Muse",
    kind: "muse",
    group: "Agent platforms",
    status: "off",
    protected: false,
    note: "Meta Muse agents spend only after Leash says yes",
    useCase:
      "Connect Meta Muse (Meta AI) agents to Leash so they cannot pull a card alone. Demo OAuth mirrors Meta consent; production wires Muse tools through the Leash spend gate before any charge.",
  },
  {
    id: "meta-ads",
    name: "Meta Ads",
    kind: "meta-ads",
    group: "Ad platforms",
    status: "connected",
    protected: true,
    note: "Pull Facebook / Meta campaigns into Leash",
    useCase: "Campaign spend from Meta Ads Buyer: pacing, CPC spikes, and invoice domains flagged here.",
  },
  {
    id: "instagram-ads",
    name: "Instagram",
    kind: "instagram-ads",
    group: "Ad platforms",
    status: "connected",
    protected: true,
    note: "Story & Reels campaign pull",
    useCase: "Instagram Ads Buyer spend syncs as live purchases under Marketing lanes.",
  },
  {
    id: "google-ads",
    name: "Google Ads",
    kind: "google-ads",
    group: "Ad platforms",
    status: "connected",
    protected: true,
    note: "Search & Performance Max pull",
    useCase: "Google Ads Scout campaigns: unprotected attempts blocked at the money rail.",
  },
  {
    id: "linkedin-ads",
    name: "LinkedIn Ads",
    kind: "linkedin-ads",
    group: "Ad platforms",
    status: "connected",
    protected: true,
    note: "B2B campaign pull",
    useCase: "LinkedIn Ads Runner pacing alerts and seat-adjacent campaign spend.",
  },
  {
    id: "gmail",
    name: "Gmail",
    kind: "gmail",
    group: "Alert rails",
    status: "connected",
    protected: true,
    note: "Email finance when Leash holds or freezes spend",
    useCase: "Alert rail: CFO gets holds, freezes, and critical flags without living in the BO.",
  },
  {
    id: "slack",
    name: "Slack",
    kind: "slack",
    group: "Alert rails",
    status: "connected",
    protected: true,
    note: "#leash-exceptions for real-time holds",
    useCase: "Alert rail: ops channel for approve/deny without leaving Slack.",
  },
  {
    id: "outlook",
    name: "Outlook",
    kind: "outlook",
    group: "Alert rails",
    status: "connected",
    protected: true,
    note: "Same alerts for Outlook shops",
    useCase: "Alert rail: mirror holds into corporate Outlook inboxes.",
  },
  {
    id: "stripe",
    name: "Stripe",
    kind: "stripe",
    group: "Money rails",
    status: "connected",
    protected: true,
    note: "Issuing / charges only after Leash says yes",
    useCase: "Money rail: single-use, merchant-locked cards minted only on Approve.",
  },
  {
    id: "ramp",
    name: "Ramp",
    kind: "ramp",
    group: "Money rails",
    status: "connected",
    protected: true,
    note: "Corporate card spend syncs into Leash",
    useCase: "Money rail: Ramp cards stay inventory; Leash decides which agent charges land.",
  },
  {
    id: "netsuite",
    name: "NetSuite",
    kind: "netsuite",
    group: "Work systems",
    status: "connected",
    protected: true,
    note: "Budgets & vendors from ERP",
    useCase: "Source of truth for department wallets and vendor domains.",
  },
  {
    id: "quickbooks",
    name: "QuickBooks",
    kind: "quickbooks",
    group: "Work systems",
    status: "connected",
    protected: true,
    note: "Books stay source of truth",
    useCase: "Post approved agent spend back to the ledger.",
  },
  {
    id: "notion",
    name: "Notion",
    kind: "notion",
    group: "Work systems",
    status: "connected",
    protected: true,
    note: "Policy docs agents may read",
    useCase: "Travel & vendor policy pages Leash attaches as evidence, not agent self-report.",
  },
];

export const CHANNEL_LABEL: Record<ChannelKind, string> = {
  "meta-ads": "Meta Ads",
  "instagram-ads": "Instagram",
  "linkedin-ads": "LinkedIn Ads",
  "google-ads": "Google Ads",
  greenhouse: "Greenhouse",
  workday: "Workday",
  billcom: "Bill.com",
  concur: "Concur",
  expedia: "Expedia",
  aws: "AWS",
  "notion-saas": "Notion",
  hubspot: "HubSpot",
};

/** Ordered lanes inside Marketing (and similar) dept maps */
export const MARKETING_LANES: { id: ChannelKind; label: string }[] = [
  { id: "meta-ads", label: "Meta / Facebook" },
  { id: "instagram-ads", label: "Instagram" },
  { id: "linkedin-ads", label: "LinkedIn" },
  { id: "google-ads", label: "Google Ads" },
  { id: "hubspot", label: "HubSpot" },
];

/** Channels available when creating/editing an agent in a department */
export const DEPT_CHANNELS: Record<DeptId, ChannelKind[]> = {
  marketing: ["meta-ads", "instagram-ads", "linkedin-ads", "google-ads", "hubspot"],
  hr: ["greenhouse", "workday"],
  finance: ["billcom", "concur"],
  ops: ["expedia"],
  it: ["aws", "notion-saas"],
};

export function deptById(id: DeptId) {
  return DEPTS.find((d) => d.id === id)!;
}

export function agentsInDept(agents: FleetAgent[], deptId: DeptId) {
  return agents.filter((a) => a.deptId === deptId);
}

/** Agent wallet budget: prefer live `budget`, fall back to protection settings. */
export function agentBudget(a: FleetAgent) {
  return a.budget || a.settings?.budget || 0;
}

/** Single source of truth for dept cards, lanes, Budgets, and live scan. */
export function deptSpend(agents: FleetAgent[], deptId: DeptId) {
  const list = agentsInDept(agents, deptId);
  const spent = list.reduce((s, a) => s + a.spent, 0);
  const budget = list.reduce((s, a) => s + agentBudget(a), 0);
  return {
    spent: Math.round(spent),
    budget: Math.round(budget),
    protected: list.filter((a) => a.protected).length,
    total: list.length,
  };
}

/** Company-wide totals = sum of every dept (same math as hub cards). */
export function companySpend(agents: FleetAgent[]) {
  const spent = agents.reduce((s, a) => s + a.spent, 0);
  const budget = agents.reduce((s, a) => s + agentBudget(a), 0);
  return {
    spent: Math.round(spent),
    budget: Math.round(budget),
    protected: agents.filter((a) => a.protected).length,
    total: agents.length,
    open: agents.filter((a) => !a.protected).length,
  };
}
