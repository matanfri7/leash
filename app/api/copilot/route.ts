import { NextResponse } from "next/server";

type Body = {
  message: string;
  selection?: { type: string; id?: string; name?: string };
  fleetSummary?: string;
};

function demoReply(message: string, selection?: Body["selection"]): string {
  const sel =
    selection?.type === "agent"
      ? `You're focused on **${selection.name}**. `
      : selection?.type === "connector"
        ? `You're looking at the **${selection.name}** connector. `
        : "";
  const lower = message.toLowerCase();
  if (lower.includes("set up") || lower.includes("setup") || lower.includes("for me")) {
    return `${sel}Suggested setup:\n1. Turn harness **on** for every payment agent\n2. Connect Claude + ChatGPT MCPs\n3. Cap Marketing & HR budgets\n4. Run a hold test on TravelBot\n\nSay **apply setup** and I'll walk the map with you.`;
  }
  if (lower.includes("test") || lower.includes("demo")) {
    return `${sel}Run these in a terminal while Live Ops is open:\n\`npm run demo:1\` approve path\n\`npm run demo:2\` scam freeze\n\`npm run demo:3\` exception hold\n\nI'll watch the feed with you.`;
  }
  if (lower.includes("harness") || lower.includes("off") || lower.includes("on")) {
    return `${sel}Toggle harness on the fleet map — drag nodes, click a card, use **Harness on/off**. Unharnessed agents can still chat via MCP but **cannot spend**.`;
  }
  if (lower.includes("budget") || lower.includes("marketing") || lower.includes("hr")) {
    return `${sel}Department budgets sit on each agent node. Marketing AdsBuyer and HR SeatBot show spend vs cap. Held payments land in Live Ops.`;
  }
  return `${sel}I can help you activate harnesses, connect firm MCPs, pull Live Ops, or run spend tests. Try: “set this up for me” or “run a scam test”.\n\n_(Demo co-pilot — add GEMINI_API_KEY to .env.local for live Gemini.)_`;
}

async function geminiReply(apiKey: string, message: string, selection?: Body["selection"], fleetSummary?: string) {
  const system = `You are Leash, a concise enterprise co-pilot inside a payment-agent control backoffice.
Help non-technical ops users: harness on/off, MCP connectors (Claude/ChatGPT/email), budgets, Live Ops exceptions.
Never invent card numbers. Never mention Cognee, You.com, or Voyage. Keep answers under 120 words. Use short bullets.
Selection: ${JSON.stringify(selection ?? {})}
Fleet: ${fleetSummary ?? "n/a"}`;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: `${system}\n\nUser: ${message}` }] }],
        generationConfig: { temperature: 0.4, maxOutputTokens: 400 },
      }),
    },
  );
  if (!res.ok) {
    const err = await res.text().catch(() => "");
    throw new Error(`Gemini HTTP ${res.status}${err ? ` · ${err.slice(0, 120)}` : ""}`);
  }
  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") ?? "";
  if (!text) throw new Error("Empty Gemini response");
  return text;
}

export async function POST(req: Request) {
  const body = (await req.json()) as Body;
  const message = (body.message || "").trim();
  if (!message) return NextResponse.json({ error: "empty" }, { status: 400 });

  const key =
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim() ||
    "";

  try {
    if (key) {
      const text = await geminiReply(key, message, body.selection, body.fleetSummary);
      return NextResponse.json({ text, provider: "gemini" });
    }
    return NextResponse.json({ text: demoReply(message, body.selection), provider: "demo" });
  } catch {
    return NextResponse.json({
      text: demoReply(message, body.selection) + "\n\n_(Gemini unavailable — demo reply.)_",
      provider: "demo",
    });
  }
}
