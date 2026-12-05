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
  | { type: "approve_held"; purchaseId?: string; agentId?: string; all?: boolean }
  | { type: "deny_held"; purchaseId?: string; agentId?: string; all?: boolean };

type CopilotLink = { label: string; href: string };

/** Prefer lite models that still have free-tier quota; skip retired 1.5/2.0 ids. */
const GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-flash-lite-latest",
  "gemini-3.1-flash-lite",
  "gemini-3.8-flash",
  "gemini-flash-latest",
] as const;

const RETRIES_PER_MODEL = 2;
const PER_ATTEMPT_MS = 5000;
const TOTAL_BUDGET_MS = 12000;

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function isRetryableStatus(status: number) {
  return status === 503 || status === 429 || status === 500 || status === 502 || status === 504;
}

function demoReply(message: string, selection?: Body["selection"], snap?: Body["boSnapshot"]): string {
  const sel =
    selection?.type === "agent"
      ? `You're on **${selection.name}**. `
      : selection?.type === "connector"
        ? `You're looking at **${selection.name}**. `
        : "";
  const lower = message.toLowerCase();
  const spent = Number(snap?.spendToday ?? snap?.totalSpent ?? 0);
  const totalSpent = Number(snap?.totalSpent ?? spent);
  const budget = Number(snap?.totalBudget ?? 0);
  const held = Number(snap?.heldExceptions ?? 0);
  const flags = Array.isArray(snap?.flags) ? (snap!.flags as Array<{ agentName?: string; label?: string; severity?: string }>) : [];
  const heldRows = Array.isArray(snap?.held)
    ? (snap!.held as Array<{ agentName?: string; merchant?: string; amount?: number }>)
    : [];

  const isSpend =
    lower.includes("total") ||
    lower.includes("overall") ||
    lower.includes("how much") ||
    lower.includes("money") ||
    lower.includes("spend") ||
    lower.includes("budget");
  const isFlags =
    lower.includes("flag") || lower.includes("ads") || lower.includes("warn") || lower.includes("critical");
  const isHeld = lower.includes("held") || lower.includes("needs you") || lower.includes("exception");

  if (isSpend) {
    return `${sel}Spend today is $${spent.toLocaleString()}. Mandate spent $${totalSpent.toLocaleString()} of $${budget.toLocaleString()}. ${held} held exception(s).`;
  }
  if (isFlags) {
    if (!flags.length) return `${sel}No active flags in the BO right now.`;
    const top = flags
      .slice(0, 4)
      .map((f) => `${f.agentName ?? "agent"}: ${f.label ?? "flag"} (${f.severity ?? "warn"})`)
      .join("; ");
    return `${sel}${flags.length} flag(s). ${top}. Open Live activity for the full queue.`;
  }
  if (isHeld) {
    if (!heldRows.length) return `${sel}No held exceptions right now.`;
    const top = heldRows
      .slice(0, 3)
      .map((h) => `${h.agentName ?? "agent"} $${Number(h.amount ?? 0).toLocaleString()} @ ${h.merchant ?? "?"}`)
      .join("; ");
    return `${sel}${held} held exception(s): ${top}. Say "approve …" or "deny …" to act.`;
  }
  if (lower.includes("approve") || lower.includes("deny") || lower.includes("protect")) {
    return `${sel}I can Approve/Deny held exceptions and open Protect from chat. Name the agent when you can.`;
  }
  return `${sel}Gemini is offline (DEMO). I can still answer spend, flags, and held from live BO data (today $${spent.toLocaleString()}, ${flags.length} flag(s), ${held} held). Ask again for general questions when Gemini is back.`;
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
    lower.includes("spend today") ||
    (lower.includes("spend") && (lower.includes("total") || lower.includes("overall") || lower.includes("all"))) ||
    (lower.includes("money") && (lower.includes("overall") || lower.includes("total") || lower.includes("all")))
  ) {
    actions.push({ type: "total_spend" });
  }
  if (lower.includes("flag") || (lower.includes("ads") && (lower.includes("warn") || lower.includes("problem") || lower.includes("critical")))) {
    actions.push({ type: "list_flags" });
  }
  if (
    lower.includes("held") ||
    lower.includes("exception") ||
    lower.includes("needs you") ||
    lower.includes("needs me")
  ) {
    if (!lower.includes("approve") && !lower.includes("deny")) actions.push({ type: "list_held" });
  }
  if (/\bapprove\b/.test(lower)) {
    const all =
      /\bapprove\s+all\b/.test(lower) ||
      lower.includes("approve all the need") ||
      lower.includes("approve the needs");
    actions.push({ type: "approve_held", all });
  }
  if (/\bdeny\b/.test(lower) || /\breject\b/.test(lower)) {
    const all = /\bdeny\s+all\b/.test(lower) || lower.includes("deny all the need");
    actions.push({ type: "deny_held", all });
  }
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

/** Ensure spend/flags/held queries always emit a BO tool action even if parsing is thin. */
function ensureBoActions(message: string, actions: CopilotAction[]): CopilotAction[] {
  const lower = message.toLowerCase();
  const hasBo = actions.some(
    (a) =>
      a.type === "total_spend" ||
      a.type === "list_flags" ||
      a.type === "list_held" ||
      a.type === "approve_held" ||
      a.type === "deny_held",
  );
  if (hasBo) return actions;
  if (lower.includes("flag") || lower.includes("warn") || lower.includes("critical") || lower.includes("ads")) {
    return [...actions, { type: "list_flags" }];
  }
  if (lower.includes("held") || lower.includes("needs you") || lower.includes("exception")) {
    return [...actions, { type: "list_held" }];
  }
  if (lower.includes("spend") || lower.includes("money") || lower.includes("budget") || lower.includes("how much")) {
    return [...actions, { type: "total_spend" }];
  }
  return actions;
}

async function geminiOnce(
  apiKey: string,
  model: string,
  message: string,
  selection?: Body["selection"],
  fleetSummary?: string,
  snap?: Body["boSnapshot"],
  timeoutMs = PER_ATTEMPT_MS,
) {
  const system = `You are Leash AI, a helpful assistant inside the Leash payment-control backoffice.

GENERAL KNOWLEDGE (required when asked):
- Answer ANY world question freely: weather, news, strategy, efficiency, science, jokes, definitions, how-tos.
- Do not refuse general questions. Do not say you only know Leash data when the user asks about the world.
- Keep general answers concise (≤150 words). No em dashes.

LEASH BACKOFFICE FACTS:
- For spend, budgets, agents, flags, held exceptions, connectors: use ONLY the BO snapshot JSON. Never invent those.
- Prefer "Protected". No card numbers.
- UI actions the client can run: total_spend, list_flags, list_held, approve_held, deny_held, open_protect, protect_all, navigate.

Selection: ${JSON.stringify(selection ?? {})}
Fleet: ${fleetSummary ?? "n/a"}
BO snapshot: ${JSON.stringify(snap ?? {})}`;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: `${system}\n\nUser: ${message}` }] }],
        generationConfig: {
          temperature: 0.15,
          maxOutputTokens: 450,
          ...(model.includes("3.8") || model.includes("2.5")
            ? { thinkingConfig: { thinkingBudget: 0 } }
            : {}),
        },
      }),
      signal: AbortSignal.timeout(Math.max(800, timeoutMs)),
    },
  );
  if (!res.ok) {
    const err = await res.text().catch(() => "");
    const e = new Error(`Gemini HTTP ${res.status}${err ? ` · ${err.slice(0, 120)}` : ""}`) as Error & {
      status?: number;
      retryable?: boolean;
      modelMissing?: boolean;
    };
    e.status = res.status;
    e.retryable = isRetryableStatus(res.status);
    e.modelMissing = res.status === 404;
    throw e;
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

async function geminiReplyWithFallback(
  apiKey: string,
  message: string,
  selection?: Body["selection"],
  fleetSummary?: string,
  snap?: Body["boSnapshot"],
) {
  let lastError: Error | null = null;
  const started = Date.now();
  for (const model of GEMINI_MODELS) {
    const remainingBudget = TOTAL_BUDGET_MS - (Date.now() - started);
    if (remainingBudget < 700) break;
    for (let attempt = 0; attempt < RETRIES_PER_MODEL; attempt++) {
      const left = TOTAL_BUDGET_MS - (Date.now() - started);
      if (left < 700) break;
      try {
        const text = await geminiOnce(
          apiKey,
          model,
          message,
          selection,
          fleetSummary,
          snap,
          Math.min(PER_ATTEMPT_MS, left),
        );
        return { text, model };
      } catch (e) {
        lastError = e instanceof Error ? e : new Error(String(e));
        const modelMissing =
          (e as { modelMissing?: boolean })?.modelMissing === true || /HTTP 404/.test(lastError.message);
        // Wrong model id: skip to next model immediately (no backoff retries)
        if (modelMissing) break;
        const is503 = /HTTP 503/.test(lastError.message) || /overloaded/i.test(lastError.message);
        const retryable =
          is503 ||
          (e as { retryable?: boolean })?.retryable === true ||
          /HTTP (429|500|502|504)/.test(lastError.message) ||
          /unavailable|timeout|TimeoutError|AbortError/i.test(lastError.message);
        if (retryable && attempt < RETRIES_PER_MODEL - 1) {
          // 503: short exponential backoff, then same model once more, then alternate
          const backoff = (is503 ? 350 : 200) * 2 ** attempt + Math.floor(Math.random() * 120);
          if (Date.now() - started + backoff >= TOTAL_BUDGET_MS) break;
          await sleep(backoff);
          continue;
        }
        // Retries exhausted or hard error: try next model (2.0-flash / 1.5-flash)
        break;
      }
    }
  }
  throw lastError ?? new Error("Gemini unavailable");
}

export async function POST(req: Request) {
  const body = (await req.json()) as Body;
  const message = (body.message || "").trim();
  if (!message) return NextResponse.json({ error: "empty" }, { status: 400 });

  const actions = ensureBoActions(message, extractActions(message));
  const links = linksForActions(actions);
  const key =
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim() ||
    "";

  try {
    if (key) {
      const { text, model } = await geminiReplyWithFallback(
        key,
        message,
        body.selection,
        body.fleetSummary,
        body.boSnapshot,
      );
      return NextResponse.json({ text, provider: "gemini", model, actions, links });
    }
    return NextResponse.json({
      text: demoReply(message, body.selection, body.boSnapshot),
      provider: "demo",
      actions,
      links,
    });
  } catch (e) {
    const detail = e instanceof Error ? e.message : "unavailable";
    // 503 / overloaded / any Gemini failure → DEMO grounded on BO snapshot
    const safeActions = ensureBoActions(message, actions);
    return NextResponse.json({
      text: `${demoReply(message, body.selection, body.boSnapshot)}\n\n_(Gemini unavailable → DEMO: ${detail.slice(0, 72)})_`,
      provider: "demo",
      actions: safeActions,
      links: linksForActions(safeActions),
    });
  }
}
