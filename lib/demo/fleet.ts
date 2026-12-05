/** Department budget agents for the fleet map. */

export type Dept = "Marketing" | "HR" | "Finance" | "Ops";

export type FleetNode = {
  id: string;
  name: string;
  dept: Dept;
  budget: number;
  spent: number;
  protected: boolean;
  status: "active" | "frozen" | "idle";
  kind: "payment" | "hub";
  x: number;
  y: number;
  beId?: string;
  tickRate: number; // $ per tick when live
};

export const DEPT_COLOR: Record<Dept, string> = {
  Marketing: "#1f45e6",
  HR: "#7c3aed",
  Finance: "#0f9f6e",
  Ops: "#d97706",
};

export const INITIAL_FLEET: FleetNode[] = [
  {
    id: "hub",
    name: "Leash",
    dept: "Finance",
    budget: 0,
    spent: 0,
    protected: true,
    status: "active",
    kind: "hub",
    x: 50,
    y: 16,
    tickRate: 0,
  },
  {
    id: "ads",
    beId: "procurebot",
    name: "Marketing Ads Budget",
    dept: "Marketing",
    budget: 12000,
    spent: 4820,
    protected: true,
    status: "active",
    kind: "payment",
    x: 22,
    y: 46,
    tickRate: 18,
  },
  {
    id: "hr-seats",
    beId: "travelbot-2",
    name: "HR Hiring Seats",
    dept: "HR",
    budget: 4500,
    spent: 1260,
    protected: true,
    status: "active",
    kind: "payment",
    x: 78,
    y: 46,
    tickRate: 7,
  },
  {
    id: "finance-ap",
    beId: "procurebot",
    name: "Finance AP Payables",
    dept: "Finance",
    budget: 25000,
    spent: 9100,
    protected: true,
    status: "active",
    kind: "payment",
    x: 50,
    y: 58,
    tickRate: 22,
  },
  {
    id: "ops-travel",
    beId: "travelbot",
    name: "Ops Travel Budget",
    dept: "Ops",
    budget: 8000,
    spent: 2340,
    protected: false,
    status: "idle",
    kind: "payment",
    x: 28,
    y: 78,
    tickRate: 11,
  },
  {
    id: "mkt-saas",
    name: "Marketing SaaS Tools",
    dept: "Marketing",
    budget: 6000,
    spent: 2105,
    protected: true,
    status: "active",
    kind: "payment",
    x: 72,
    y: 78,
    tickRate: 5,
  },
];

export type ConnectorKind =
  | "claude"
  | "chatgpt"
  | "gmail"
  | "outlook"
  | "slack"
  | "stripe"
  | "netsuite"
  | "quickbooks"
  | "ramp"
  | "notion";

export type UserConnector = {
  id: string;
  name: string;
  kind: ConnectorKind;
  group: "Talk to Leash" | "Money movement" | "Reach people" | "Work OS";
  status: "connected" | "pending" | "off";
  protected: boolean;
  note: string;
};

export const USER_CONNECTORS: UserConnector[] = [
  {
    id: "claude",
    name: "Claude",
    kind: "claude",
    group: "Talk to Leash",
    status: "connected",
    protected: true,
    note: "Agent spend tools go through Leash first",
  },
  {
    id: "chatgpt",
    name: "ChatGPT",
    kind: "chatgpt",
    group: "Talk to Leash",
    status: "connected",
    protected: true,
    note: "MCP bridge for payment actions",
  },
  {
    id: "gmail",
    name: "Gmail",
    kind: "gmail",
    group: "Reach people",
    status: "connected",
    protected: false,
    note: "Alert finance when something is held",
  },
  {
    id: "outlook",
    name: "Outlook",
    kind: "outlook",
    group: "Reach people",
    status: "off",
    protected: false,
    note: "Same alerts for Outlook users",
  },
  {
    id: "slack",
    name: "Slack",
    kind: "slack",
    group: "Reach people",
    status: "pending",
    protected: false,
    note: "Exception channel for holds & freezes",
  },
  {
    id: "stripe",
    name: "Stripe",
    kind: "stripe",
    group: "Money movement",
    status: "connected",
    protected: true,
    note: "Issuing / charges monitored",
  },
  {
    id: "ramp",
    name: "Ramp",
    kind: "ramp",
    group: "Money movement",
    status: "off",
    protected: false,
    note: "Corporate card spend sync",
  },
  {
    id: "netsuite",
    name: "NetSuite",
    kind: "netsuite",
    group: "Work OS",
    status: "off",
    protected: false,
    note: "Budgets from ERP",
  },
  {
    id: "quickbooks",
    name: "QuickBooks",
    kind: "quickbooks",
    group: "Work OS",
    status: "off",
    protected: false,
    note: "Books stay source of truth",
  },
  {
    id: "notion",
    name: "Notion",
    kind: "notion",
    group: "Work OS",
    status: "connected",
    protected: false,
    note: "Policy docs agents can read",
  },
];
