/** Payment-agent fleet for orchard map. BE IDs preserved where they exist. */

export type Dept = "Marketing" | "HR" | "Finance" | "Ops";

export type FleetNode = {
  id: string;
  name: string;
  dept: Dept;
  budget: number;
  spent: number;
  harnessOn: boolean;
  status: "active" | "frozen" | "idle";
  kind: "payment" | "channel";
  x: number; // % of map
  y: number;
  beId?: string; // maps to /api agents when present
};

export const DEPT_COLOR: Record<Dept, string> = {
  Marketing: "#5B8DEF",
  HR: "#A78BFA",
  Finance: "#3DDC97",
  Ops: "#F5A524",
};

export const INITIAL_FLEET: FleetNode[] = [
  {
    id: "hub",
    name: "Leash",
    dept: "Finance",
    budget: 0,
    spent: 0,
    harnessOn: true,
    status: "active",
    kind: "payment",
    x: 50,
    y: 18,
  },
  {
    id: "procurebot",
    beId: "procurebot",
    name: "ProcureBot",
    dept: "Ops",
    budget: 400,
    spent: 0,
    harnessOn: true,
    status: "active",
    kind: "payment",
    x: 22,
    y: 48,
  },
  {
    id: "travelbot",
    beId: "travelbot",
    name: "TravelBot",
    dept: "Marketing",
    budget: 500,
    spent: 0,
    harnessOn: true,
    status: "active",
    kind: "payment",
    x: 50,
    y: 58,
  },
  {
    id: "travelbot-2",
    beId: "travelbot-2",
    name: "TravelBot-2",
    dept: "HR",
    budget: 600,
    spent: 0,
    harnessOn: true,
    status: "active",
    kind: "payment",
    x: 78,
    y: 48,
  },
  {
    id: "seat-bot",
    name: "SeatBot",
    dept: "HR",
    budget: 1200,
    spent: 240,
    harnessOn: false,
    status: "idle",
    kind: "payment",
    x: 68,
    y: 78,
  },
  {
    id: "ads-bot",
    name: "AdsBuyer",
    dept: "Marketing",
    budget: 5000,
    spent: 1820,
    harnessOn: true,
    status: "active",
    kind: "payment",
    x: 32,
    y: 78,
  },
];

export type UserConnector = {
  id: string;
  name: string;
  kind: "claude" | "chatgpt" | "email" | "slack" | "erp" | "custom";
  status: "connected" | "pending" | "off";
  harnessed: boolean;
  note: string;
};

export const USER_CONNECTORS: UserConnector[] = [
  {
    id: "claude",
    name: "Claude",
    kind: "claude",
    status: "connected",
    harnessed: true,
    note: "Payment tools routed through Leash",
  },
  {
    id: "chatgpt",
    name: "ChatGPT",
    kind: "chatgpt",
    status: "connected",
    harnessed: true,
    note: "MCP bridge · spend tools wrapped",
  },
  {
    id: "email",
    name: "Work email",
    kind: "email",
    status: "connected",
    harnessed: false,
    note: "Notify on holds & freezes",
  },
  {
    id: "slack",
    name: "Slack",
    kind: "slack",
    status: "pending",
    harnessed: false,
    note: "Exception alerts",
  },
  {
    id: "netsuite",
    name: "NetSuite",
    kind: "erp",
    status: "off",
    harnessed: false,
    note: "Budget sync",
  },
];
