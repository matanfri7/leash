import { NextResponse } from "next/server";

type Body = {
  message: string;
  selection?: { type: string; id?: string; name?: string };
  fleetSummary?: string;
  boSnapshot?: {
    totalSpent?: number;
    totalBudget?: number;
    agentCount?: number;
    heldExceptions?: number;
    unprotectedAgents?: string[];
    connectorsConnected?: number;
    agents?: Array<{
      id: string;
      name: string;
      dept: string;
      protected: boolean;
      spent: number;
      budget: number;
      status: string;
    }>;
    recentPurchases?: Array<{
      id: string;
      agentId: string;
      merchant: string;
      amount: number;
      status: string;
    }>;
  };
};

export type CopilotAction =
  | { type: "navigate"; href: string }
  | { type: "open_protect"; agentId?: string; intent: "protect" | "unprotect" }
  | { type: "protect_all" }
  | { type: "total_spend" };

type CopilotLink = { label: string; href: string };

function demoReply(message: string, selection?: Body["selection"], snap?: Body["boSnapshot"]): string {
  const sel =
    selection?.type === "agent"
      ? `You're on **${selection.name}**. `
      : selection?.type === "connector"
        ? `You're looking at **${selection.name}**. `
        : "";
  const lower = message.toLowerCase();
  if (lower.includes("total") || lower.includes("overall") || lower.includes("how much")) {
    const spent = snap?.totalSpent ?? 0;
    const budget = snap?.totalBudget ?? 0;
    return `${sel}Overall spend from the live BO is $${spent.toLocaleString()} of $${budget.toLocaleString()} budget.`;
  }
  if (lower.includes("protect") || lower.includes("set up") || lower.includes("setup")) {
    return `${sel}I can open Protect confirm for an agent, or protect every unprotected wallet. Try "protect all" or "unprotect Google Ads Scout".`;
  }
  if (lower.includes("test") || lower.includes("scam")) {
    return `${sel}Open Live activity, then run \`npm run demo:2\` for a scam freeze. I'll watch the queue with you.`;
  }
  return `${sel}I can open Budgets/Connections, total spend, or Protect/Unprotect with a confirm. Try "show all agents" or "total spend".`;
}

function extractActions(message: string): CopilotAction[] {
  const lower = message.toLowerCase();
  const actions: CopilotAction[] = [];
  if (
    lower.includes("all agents") ||
    lower.includes("open budgets") ||
    lower.includes("show agents") ||
    lower.includes("budgets page")
  ) {
    actions.push({ type: "navigate", href: "/mandates" });
  }
  if (lower.includes("connection") || lower.includes("connectors") || lower.includes("what can")) {
    actions.push({ type: "navigate", href: "/connectors" });
  }
  if (lower.includes("live activity") || lower.includes("ops")) {
    actions.push({ type: "navigate", href: "/ops" });
  }
  if (lower.includes("history") || lower.includes("audit")) {
    actions.push({ type: "navigate", href: "/audit" });
  }
  if (lower.includes("home") || lower.includes("map") || lower.includes("company")) {
    actions.push({ type: "navigate", href: "/" });
  }
  if (
    lower.includes("total spend") ||
    lower.includes("overall spend") ||
    lower.includes("how much") ||
    lower.includes("sum spend")
  ) {
    actions.push({ type: "total_spend" });
  }
  if (lower.includes("protect all") || lower.includes("protect every")) {
    actions.push({ type: "protect_all" });
  } else if (lower.includes("unprotect")) {
    actions.push({ type: "open_protect", intent: "unprotect" });
  } else if (/\bprotect\b/.test(lower) && !lower.includes("settings")) {
    actions.push({ type: "open_protect", intent: "protect" });
  }
  return actions;
}

function linksForActions(actions: CopilotAction[]): CopilotLink[] {
  const links: CopilotLink[] = [];
  for (const a of actions) {
    if (a.type === "navigate") {
      const label =
        a.href === "/mandates"
          ? "Budgets"
          : a.href === "/connectors"
            ? "Connections"
            : a.href === "/ops"
              ? "Live activity"
              : a.href === "/audit"
                ? "History"
                : a.href === "/"
                  ? "Home"
                  : a.href;
      links.push({ label, href: a.href });
    }
    if (a.type === "total_spend") {
      links.push(
        { label: "Live activity", href: "/ops" },
        { label: "Budgets", href: "/mandates" },
        { label: "History", href: "/audit" },
      );
    }
    if (a.type === "protect_all" || a.type === "open_protect") {
      links.push({ label: "Budgets", href: "/mandates" }, { label: "Home", href: "/" });
    }
  }
  return links.filter((l, i, arr) => arr.findIndex((x) => x.href === l.href) === i);
}

async function geminiReply(
  apiKey: string,
  message: string,
  selection?: Body["selection"],
  fleetSummary?: string,
  snap?: Body["boSnapshot"],
) {
  const system = `You are Leash AI, co-pilot for the Leash payment-control backoffice.
GROUNDING RULES (strict):
- Answer ONLY from the BO snapshot JSON below. Never invent agents, spend, merchants, or connectors.
- Prefer "Protected". Never say harness/Cognee/Voyage. Never invent card numbers.
- When you take or recommend an action, name the in-app page (Home, Live activity, Connections, Budgets, History) and path (/ , /ops, /connectors, /mandates, /audit).
- Be concise (≤70 words). No em dashes.
Selection: ${JSON.stringify(selection ?? {})}
Fleet summary: ${fleetSummary ?? "n/a"}
BO snapshot (source of truth): ${JSON.stringify(snap ?? {})}`;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: `${system}\n\nUser: ${message}` }] }],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 400,
          thinkingConfig: { thinkingBudget: 0 },
        },
      }),
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!res.ok) {
    const err = await res.text().catch(() => "");
    throw new Error(`Gemini HTTP ${res.status}${err ? ` · ${err.slice(0, 120)}` : ""}`);
  }
  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
  };
  const parts = json.candidates?.[0]?.content?.parts ?? [];
  const text = parts
    .filter((p) => !p.thought && p.text)
    .map((p) => p.text)
    .join("")
    .trim()
    .replace(/[—–]/g, ",");
  if (!text) throw new Error("Empty Gemini response");
  return text;
}

export async function POST(req: Request) {
  const body = (await req.json()) as Body;
  const message = (body.message || "").trim();
  if (!message) return NextResponse.json({ error: "empty" }, { status: 400 });

  const actions = extractActions(message);
  const links = linksForActions(actions);
  const key =
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim() ||
    "";

  try {
    if (key) {
      const text = await geminiReply(key, message, body.selection, body.fleetSummary, body.boSnapshot);
      return NextResponse.json({ text, provider: "gemini", actions, links });
    }
    return NextResponse.json({
      text: demoReply(message, body.selection, body.boSnapshot),
      provider: "demo",
      actions,
      links,
    });
  } catch (e) {
    const detail = e instanceof Error ? e.message : "unavailable";
    return NextResponse.json({
      text: `${demoReply(message, body.selection, body.boSnapshot)}\n\n_(Gemini: ${detail.slice(0, 80)})_`,
      provider: "demo",
      actions,
      links,
    });
  }
}
