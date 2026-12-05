import { NextResponse } from "next/server";

type Body = {
  message: string;
  selection?: { type: string; id?: string; name?: string };
  fleetSummary?: string;
};

function demoReply(message: string, selection?: Body["selection"]): string {
  const sel =
    selection?.type === "agent"
      ? `You're on **${selection.name}**. `
      : selection?.type === "connector"
        ? `You're looking at **${selection.name}**. `
        : "";
  const lower = message.toLowerCase();
  if (lower.includes("protect") || lower.includes("set up") || lower.includes("setup") || lower.includes("for me")) {
    return `${sel}Here’s the quick setup:\n1. Mark every budget **Protected** on the map\n2. Connect Claude + ChatGPT + Stripe\n3. Watch spend tick under each department\n4. Open Live activity and run a hold test\n\nClick any unprotected card to fix it.`;
  }
  if (lower.includes("test") || lower.includes("demo") || lower.includes("scam")) {
    return `${sel}In a terminal with Live activity open:\n\`npm run demo:1\` clean approve\n\`npm run demo:2\` scam → freeze\n\`npm run demo:3\` over-budget hold\n\nI’ll watch the queue with you.`;
  }
  if (lower.includes("unprotect") || lower.includes("open") || lower.includes("off")) {
    return `${sel}Unprotected budgets can still talk via MCP but **cannot spend**. Flip them to Protected on the Home map.`;
  }
  if (lower.includes("budget") || lower.includes("marketing") || lower.includes("hr")) {
    return `${sel}Each card is a department wallet. Numbers tick live while Protected. Held payments show up under Live activity.`;
  }
  return `${sel}I can protect budgets, connect tools, or run spend tests. Try “Protect every budget” or “Run a scam test”.\n\n_(Demo AI — add GEMINI_API_KEY for live Gemini.)_`;
}

async function geminiReply(apiKey: string, message: string, selection?: Body["selection"], fleetSummary?: string) {
  const system = `You are Leash AI, a friendly co-pilot in a light payment-control backoffice.
Help non-technical users: Protected/Unprotected budgets, Connections (Claude/ChatGPT/Gmail/Stripe), Live activity exceptions.
Never invent card numbers. Never mention Cognee, You.com, Voyage, or "harness". Prefer "Protected". Keep under 120 words.
Selection: ${JSON.stringify(selection ?? {})}
Fleet: ${fleetSummary ?? "n/a"}`;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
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
