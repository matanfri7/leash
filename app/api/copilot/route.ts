import { NextResponse } from "next/server";

type Body = {
  message: string;
  selection?: { type: string; id?: string; name?: string };
  fleetSummary?: string;
};

export type CopilotAction =
  | { type: "navigate"; href: string }
  | { type: "open_protect"; agentId?: string; intent: "protect" | "unprotect" }
  | { type: "protect_all" }
  | { type: "total_spend" };

function demoReply(message: string, selection?: Body["selection"]): string {
  const sel =
    selection?.type === "agent"
      ? `You're on **${selection.name}**. `
      : selection?.type === "connector"
        ? `You're looking at **${selection.name}**. `
        : "";
  const lower = message.toLowerCase();
  if (lower.includes("total") || lower.includes("how much")) {
    return `${sel}Ask me “total spend” anytime — I’ll sum every department wallet from the live map.`;
  }
  if (lower.includes("protect") || lower.includes("set up") || lower.includes("setup")) {
    return `${sel}I can open Protect confirm for an agent, or protect every unprotected wallet. Try “protect all” or “unprotect Google Ads Scout”.`;
  }
  if (lower.includes("test") || lower.includes("scam")) {
    return `${sel}Open Live activity, then run \`npm run demo:2\` for a scam freeze. I’ll watch the queue with you.`;
  }
  return `${sel}I can open Budgets/Connections, total spend, or Protect/Unprotect with a confirm. Try “show all agents” or “total spend”.`;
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
  if (lower.includes("home") || lower.includes("map") || lower.includes("company")) {
    actions.push({ type: "navigate", href: "/" });
  }
  if (lower.includes("total spend") || lower.includes("how much") || lower.includes("sum spend")) {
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

async function geminiReply(
  apiKey: string,
  message: string,
  selection?: Body["selection"],
  fleetSummary?: string,
) {
  const system = `You are Leash AI, a sharp co-pilot for a payment-control backoffice (light Keiki UI).
Users manage company→department→agents. Prefer "Protected". Never invent card numbers. Never say harness/Cognee/Voyage.
Be concise (≤80 words). If they ask for totals, pages, or protect, acknowledge the action will run in the UI.
Selection: ${JSON.stringify(selection ?? {})}
Fleet: ${fleetSummary ?? "n/a"}`;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: `${system}\n\nUser: ${message}` }] }],
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: 512,
          // Prevent thinking tokens from eating the whole budget (empty replies / endless wait).
          thinkingConfig: { thinkingBudget: 0 },
        },
      }),
      signal: AbortSignal.timeout(22000),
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
    .trim();
  if (!text) throw new Error("Empty Gemini response");
  return text;
}

export async function POST(req: Request) {
  const body = (await req.json()) as Body;
  const message = (body.message || "").trim();
  if (!message) return NextResponse.json({ error: "empty" }, { status: 400 });

  const actions = extractActions(message);
  const key =
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim() ||
    "";

  try {
    if (key) {
      const text = await geminiReply(key, message, body.selection, body.fleetSummary);
      return NextResponse.json({ text, provider: "gemini", actions });
    }
    return NextResponse.json({ text: demoReply(message, body.selection), provider: "demo", actions });
  } catch (e) {
    const detail = e instanceof Error ? e.message : "unavailable";
    return NextResponse.json({
      text: `${demoReply(message, body.selection)}\n\n_(Gemini: ${detail.slice(0, 80)})_`,
      provider: "demo",
      actions,
    });
  }
}
