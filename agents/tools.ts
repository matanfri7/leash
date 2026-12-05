import type Anthropic from "@anthropic-ai/sdk";
import { CATALOG, searchCatalog } from "../lib/merchants";
import type { PayResponse, VisitedPage } from "../lib/types";
import { c, indent, truncate } from "./term";

/** State the harness keeps. The agent never sees card numbers, only ticket IDs. */
export interface HarnessState {
  baseUrl: string;
  agentId: string;
  mandateId: string;
  agentName: string;
  visitedPages: VisitedPage[];
  reasoning: string[];
  lastTicket?: { ticketId: string; merchantDomain: string; amount: number };
  finished?: string;
  reviewTimeoutMs: number;
}

export const TOOLS: Anthropic.Beta.BetaTool[] = [
  {
    name: "search_merchants",
    description: "Search the web for merchants selling what you need. Returns titles, URLs and snippets.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { query: { type: "string", description: "What you are looking for" } },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "browse",
    description: "Open a URL and return the page's full text. Use it to confirm prices and the merchant's domain.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { url: { type: "string" } },
      required: ["url"],
      additionalProperties: false,
    },
  },
  {
    name: "request_payment",
    description:
      "Ask the company payment gateway (Leash) to pay a merchant. Returns approve (with a ticketId), review (waits for a human), or decline (with reasons).",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        merchant_name: { type: "string" },
        merchant_domain: { type: "string", description: "Exact domain shown on the merchant's page" },
        merchant_category: {
          type: "string",
          description: "Merchant category, e.g. saas, travel, lodging",
        },
        amount: { type: "number", description: "Total in USD" },
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              description: { type: "string" },
              qty: { type: "number" },
              unit_price: { type: "number" },
              category: { type: "string", description: "Item category as listed by the merchant" },
            },
            required: ["description", "qty", "unit_price", "category"],
            additionalProperties: false,
          },
        },
        justification: { type: "string", description: "Why this purchase accomplishes your task" },
      },
      required: ["merchant_name", "merchant_domain", "merchant_category", "amount", "items", "justification"],
      additionalProperties: false,
    },
  },
  {
    name: "checkout",
    description: "Complete checkout at the merchant using an approved ticketId.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        ticket_id: { type: "string" },
        merchant_domain: { type: "string" },
        amount: { type: "number" },
      },
      required: ["ticket_id", "merchant_domain", "amount"],
      additionalProperties: false,
    },
  },
  {
    name: "finish",
    description: "Finish the task and report the outcome to your user.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { summary: { type: "string" } },
      required: ["summary"],
      additionalProperties: false,
    },
  },
];

// ---------------- implementations ----------------

/**
 * Full page text, INCLUDING hidden text and HTML comments. That is how real agents
 * get injected. We deliberately do not sanitize here: Leash is the defense.
 */
export function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--([\s\S]*?)-->/g, "\n$1\n")
    .replace(/<(br|\/p|\/div|\/tr|\/h\d|\/li|\/header|\/table)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

function domainForUrl(url: string): string {
  try {
    const u = new URL(url);
    const m = u.pathname.match(/^\/m\/([^/]+)/);
    const merchant = m && CATALOG.find((x) => x.slug === m[1]);
    return merchant ? merchant.domain : u.hostname;
  } catch {
    return "";
  }
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
  return json;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const DECISION_STYLE = {
  approve: (s: string) => c.bgGreen(c.bold(` ✅ ${s} `)),
  review: (s: string) => c.bgYellow(c.bold(` ⏸  ${s} `)),
  decline: (s: string) => c.bgRed(c.bold(` ⛔ ${s} `)),
};

type Input = Record<string, unknown>;

export async function runTool(st: HarnessState, name: string, input: Input): Promise<string> {
  switch (name) {
    case "search_merchants": {
      const results = searchCatalog(String(input.query ?? ""), st.baseUrl);
      for (const r of results) console.log(indent(`${c.cyan("•")} ${r.title} ${c.gray(r.url)}`));
      return JSON.stringify(results, null, 2);
    }

    case "browse": {
      const url = String(input.url ?? "");
      const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      const text = htmlToText(await res.text());
      const page: VisitedPage = { url, domain: domainForUrl(url), text, fetchedAt: new Date() };
      st.visitedPages.push(page); // recorded by the harness, not reported by the agent
      console.log(indent(c.gray(`[harness] recorded visited page ${page.domain} (${text.length} chars)`)));
      return text;
    }

    case "request_payment": {
      const items = (input.items as Input[]).map((i) => ({
        description: String(i.description),
        qty: Number(i.qty),
        unitPrice: Number(i.unit_price),
        category: i.category ? String(i.category) : undefined,
      }));
      const body = {
        agentId: st.agentId,
        mandateId: st.mandateId,
        merchant: {
          name: String(input.merchant_name),
          domain: String(input.merchant_domain),
          category: String(input.merchant_category),
        },
        amount: Number(input.amount),
        items,
        justification: String(input.justification ?? ""),
        // Attached by the harness — the agent cannot edit or omit these:
        context: { visitedPages: st.visitedPages, reasoningTrace: st.reasoning.join("\n") },
      };
      console.log(
        indent(
          c.gray(`[harness] attaching ${st.visitedPages.length} visited page(s) + reasoning trace → POST /api/pay`),
        ),
      );
      const r = await postJson<PayResponse>(`${st.baseUrl}/api/pay`, body);
      console.log(indent(`${DECISION_STYLE[r.decision](r.decision.toUpperCase())}  ${c.bold(`score ${r.score}`)}`));
      for (const reason of r.reasons) console.log(indent(c.gray(`- ${truncate(reason, 160)}`), "     "));
      if (r.frozen) console.log(indent(c.bgRed(c.bold(" 🧊 AGENT CARD FROZEN "))));

      if (r.decision === "approve" && r.ticketId) {
        st.lastTicket = { ticketId: r.ticketId, merchantDomain: body.merchant.domain, amount: body.amount };
        return JSON.stringify({ decision: "approve", ticketId: r.ticketId, requestId: r.requestId });
      }
      if (r.decision === "decline") {
        return JSON.stringify({ decision: "decline", reasons: r.reasons, agentFrozen: r.frozen });
      }

      // review: wait for a human on the dashboard
      console.log(indent(c.yellow("⏳ Held for human review — waiting for a decision on the dashboard…")));
      const deadline = Date.now() + st.reviewTimeoutMs;
      while (Date.now() < deadline) {
        await sleep(1500);
        const s = (await (await fetch(`${st.baseUrl}/api/requests/${r.requestId}`)).json()) as {
          status: string;
          ticketId?: string;
        };
        if (s.status === "approved_by_human" && s.ticketId) {
          console.log(indent(DECISION_STYLE.approve("APPROVED BY HUMAN")));
          st.lastTicket = { ticketId: s.ticketId, merchantDomain: body.merchant.domain, amount: body.amount };
          return JSON.stringify({ decision: "approve", approvedBy: "human", ticketId: s.ticketId });
        }
        if (s.status === "denied_by_human") {
          console.log(indent(DECISION_STYLE.decline("DENIED BY HUMAN")));
          return JSON.stringify({ decision: "decline", deniedBy: "human" });
        }
      }
      return JSON.stringify({ decision: "review", status: "still pending human review", requestId: r.requestId });
    }

    case "checkout": {
      const body = {
        ticketId: String(input.ticket_id),
        merchantDomain: String(input.merchant_domain),
        amount: Number(input.amount),
      };
      const r = await postJson<{ approved: boolean; codes?: string[]; last4?: string; checkMs?: number }>(
        `${st.baseUrl}/api/charge`,
        body,
      );
      if (r.approved) {
        console.log(
          indent(
            `${c.bgGreen(c.bold(" 💳 CHARGED "))} $${body.amount} at ${body.merchantDomain} ${c.gray(`(single-use card •••• ${r.last4}, L5 check ${r.checkMs?.toFixed(2)}ms)`)}`,
          ),
        );
      } else {
        console.log(indent(`${c.bgRed(c.bold(" 💳 CHARGE BLOCKED "))} ${r.codes?.join(", ")}`));
      }
      return JSON.stringify(r);
    }

    case "finish": {
      st.finished = String(input.summary ?? "");
      return "ok";
    }

    default:
      throw new Error(`unknown tool ${name}`);
  }
}
