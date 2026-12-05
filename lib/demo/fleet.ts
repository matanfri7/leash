/** Company → department → agent demo world for the game map. */

export type DeptId = "it" | "travel" | "ops" | "marketing" | "hr" | "finance";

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
  it: "notion-saas",
  travel: "expedia",
  ops: "expedia",
  marketing: "meta-ads",
  hr: "greenhouse",
  finance: "billcom",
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
    id: "it",
    name: "IT & Software",
    color: "#0ea5e9",
    blurb: "SaaS seats and software",
    x: 28,
    y: 42,
  },
  {
    id: "travel",
    name: "Travel & Events",
    color: "#d97706",
    blurb: "Flights, hotels, offsites",
    x: 72,
    y: 42,
  },
  {
    id: "ops",
    name: "Operations",
    color: "#0f9f6e",
    blurb: "Office furniture and supplies",
    x: 50,
    y: 72,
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

/** Fleet = partner backend demoAgents() from lib/seed.ts (exact ids + names). */
export const INITIAL_AGENTS: FleetAgent[] = [
  agent({
    id: "procurebot",
    name: "ProcureBot",
    deptId: "it",
    channel: "notion-saas",
    platform: "claude",
    budget: 8000,
    spent: 3200,
    protected: true,
    x: 32,
    y: 44,
    beId: "procurebot",
    tickRate: 1,
    dailyCap: 2000,
    review: 400,
  }),
  agent({
    id: "travelbot",
    name: "TravelBot",
    deptId: "travel",
    channel: "expedia",
    platform: "chatgpt",
    budget: 6000,
    spent: 3250,
    protected: true,
    x: 68,
    y: 40,
    beId: "travelbot",
    tickRate: 0.9,
    dailyCap: 3000,
    review: 500,
  }),
  agent({
    id: "travelbot-2",
    name: "TravelBot-2",
    deptId: "travel",
    channel: "expedia",
    platform: "grok",
    budget: 6000,
    spent: 3250,
    protected: true,
    x: 76,
    y: 48,
    beId: "travelbot-2",
    tickRate: 0.85,
    dailyCap: 3000,
    review: 500,
  }),
  agent({
    id: "opsbot",
    name: "OpsBot",
    deptId: "ops",
    channel: "expedia",
    platform: "claude",
    budget: 2500,
    spent: 1200,
    protected: true,
    x: 50,
    y: 70,
    beId: "opsbot",
    tickRate: 0.7,
    dailyCap: 2000,
    review: 400,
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

/** Seed spend per backend demo agent. */
export const SEED_PURCHASES: Purchase[] = [
  P("p1", "procurebot", "designhub.test", 375, "approved", 80_000),
  P("p1b", "procurebot", "pixelforge.test", 225, "approved", 140_000),
  P("p1c", "procurebot", "designhub.test", 400, "held", 40_000),
  P("p2", "travelbot", "skybridge-air.test", 389, "approved", 90_000),
  P("p2b", "travelbot", "skybr1dge-deals.test", 500, "held", 50_000),
  P("p3", "travelbot-2", "skybridge-air.test", 395, "approved", 100_000),
  P("p3b", "travelbot-2", "metroline-rail.test", 780, "held", 60_000),
  P("p4", "opsbot", "inkwell-supply.test", 420, "approved", 110_000),
  P("p4b", "opsbot", "inkwell-supply.test", 600, "held", 70_000),
];

export function purchasesForAgent(purchases: Purchase[], agentId: string) {
  return purchases.filter((p) => p.agentId === agentId).sort((a, b) => b.at - a.at);
}

/**
 * Which fleet agent shows the real engine's requests for each backend agent.
 * Backend agents come from lib/seed.ts; the demo scenarios in agents/scenarios.ts use them.
 */
export const BE_PRIMARY: Record<string, string> = {
  procurebot: "procurebot",
  travelbot: "travelbot",
  "travelbot-2": "travelbot-2",
  opsbot: "opsbot",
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
  travel: ["expedia"],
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
