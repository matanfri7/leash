import { NextResponse } from "next/server";

type Body = {
  message: string;
  selection?: { type: string; id?: string; name?: string };
  fleetSummary?: string;
  boSnapshot?: Record<string, unknown>;
};

export type CopilotAction =
  | { type: "navigate"; href: string }
  | { type: "open_protect"; agentId?: string; intent: "protect" | "unprotect" | "settings" }
  | { type: "protect_all" }
  | { type: "total_spend" }
  | { type: "list_flags" }
  | { type: "list_held" }
  | { type: "approve_held"; purchaseId?: string; agentId?: string }
  | { type: "deny_held"; purchaseId?: string; agentId?: string };

type CopilotLink = { label: string; href: string };

function demoReply(message: string, selection?: Body["selection"], snap?: Body["boSnapshot"]): string {
  const sel =
    selection?.type === "agent"
      ? `You're on **${selection.name}**. `
      : selection?.type === "connector"
        ? `You're looking at **${selection.name}**. `
        : "";
  const lower = message.toLowerCase();
  const spent = Number(snap?.spendToday ?? snap?.totalSpent ?? 0);
  const budget = Number(snap?.totalBudget ?? 0);
  const held = Number(snap?.heldExceptions ?? 0);
  const flags = Array.isArray(snap?.flags) ? (snap!.flags as unknown[]) : [];

  if (lower.includes("total") || lower.includes("overall") || lower.includes("how much") || lower.includes("money")) {
    return `${sel}Spend today is $${spent.toLocaleString()}. Mandate budget across agents is $${budget.toLocaleString()}. ${held} held exception(s).`;
  }
  if (lower.includes("flag") || lower.includes("ads")) {
    return `${sel}${flags.length} flag(s) in the BO. Open Live activity for Critical vs Warnings, or ask me to Protect an agent.`;
  }
  if (lower.includes("held") || lower.includes("needs you") || lower.includes("exception")) {
    return `${sel}${held} held exception(s) need Approve or Deny. Say "approve Meta Ads Buyer" or "deny the held".`;
  }
  if (lower.includes("approve") || lower.includes("deny") || lower.includes("protect")) {
    return `${sel}I can Approve/Deny held exceptions and open Protect from chat. Name the agent when you can.`;
  }
  return `${sel}I only use live BO data: spend, flags, held exceptions, agents, connectors. Try "overall money", "flagged ads", or "approve the held".`;
}

function extractActions(message: string): CopilotAction[] {
  const lower = message.toLowerCase();
  const actions: CopilotAction[] = [];
  if (lower.includes("all agents") || lower.includes("open budgets") || lower.includes("show agents")) {
    actions.push({ type: "navigate", href: "/mandates" });
  }
  if (lower.includes("connection") || lower.includes("connectors")) {
    actions.push({ type: "navigate", href: "/connectors" });
  }
  if (lower.includes("live activity") || lower.includes("ops") || lower.includes("needs you")) {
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
    lower.includes("overall money") ||
    lower.includes("how much") ||
    lower.includes("spend today")
  ) {
    actions.push({ type: "total_spend" });
  }
  if (lower.includes("flag") || (lower.includes("ads") && (lower.includes("warn") || lower.includes("problem")))) {
    actions.push({ type: "list_flags" });
  }
  if (lower.includes("held") || lower.includes("exception")) {
    if (!lower.includes("approve") && !lower.includes("deny")) actions.push({ type: "list_held" });
  }
  if (/\bapprove\b/.test(lower)) actions.push({ type: "approve_held" });
  if (/\bdeny\b/.test(lower) || /\breject\b/.test(lower)) actions.push({ type: "deny_held" });
  if (lower.includes("protect all") || lower.includes("protect every")) {
    actions.push({ type: "protect_all" });
  } else if (lower.includes("unprotect")) {
    actions.push({ type: "open_protect", intent: "unprotect" });
  } else if (lower.includes("protect settings")) {
    actions.push({ type: "open_protect", intent: "settings" });
  } else if (/\bprotect\b/.test(lower) && !lower.includes("protected")) {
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
    if (
      a.type === "total_spend" ||
      a.type === "list_flags" ||
      a.type === "list_held" ||
      a.type === "approve_held" ||
      a.type === "deny_held"
    ) {
      links.push({ label: "Live activity", href: "/ops" });
    }
    if (a.type === "protect_all" || a.type === "open_protect") {
      links.push({ label: "Budgets", href: "/mandates" }, { label: "Live activity", href: "/ops" });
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
  const system = `You are Leash AI for the Leash payment-control backoffice.
GROUNDING (strict):
- Answer ONLY from the BO snapshot JSON. Never invent agents, spend, merchants, flags, or connectors.
- You can explain overall money (spendToday, totals), flagged ads/warnings, and held "Needs you" items.
- UI actions available (client will run them): total_spend, list_flags, list_held, approve_held, deny_held, open_protect, protect_all, navigate.
- Prefer "Protected". Never say harness/Cognee/Voyage. No card numbers. No em dashes. ≤80 words.
- If the user asks to approve/deny/protect, acknowledge and name the agent from the snapshot when present.
Selection: ${JSON.stringify(selection ?? {})}
Fleet: ${fleetSummary ?? "n/a"}
BO snapshot: ${JSON.stringify(snap ?? {})}`;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: `${system}\n\nUser: ${message}` }] }],
        generationConfig: {
          temperature: 0.15,
          maxOutputTokens: 450,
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
