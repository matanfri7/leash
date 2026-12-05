/**
 * Merchant reputation (L2, sponsor: You.com). For domains outside the known-merchant registry:
 *   You.com search "<domain> scam" + "<domain> reviews fraud" → Gemini summarizes (results wrapped
 *   in <untrusted>) → { reputation, reason, sources } → BAD_REPUTATION (+30) with source URLs.
 * Cached in MongoDB `merchant_reputation` (TTL index: 24h). Fictional .test domains use fixtures.
 */
import type { Collections } from "./db";
import { withIntegration } from "./integrations/_base";
import { youConfigured, youSearch, type WebResult } from "./integrations/youcom";
import { generateJSON, untrusted, UNTRUSTED_RULE } from "./llm";
import type { Enricher } from "./risk/engine";
import { RISK_CONFIG } from "./risk/risk-config";
import type { Signal } from "./types";

export type Reputation = "good" | "neutral" | "bad" | "unknown";

export interface MerchantReputation {
  _id: string; // domain
  reputation: Reputation;
  reason: string;
  sources: { url: string; title: string }[];
  /** live = You.com + Gemini; fixture = demo .test domain; mock = You.com unavailable. */
  mode: "live" | "fixture" | "mock";
  checkedAt: Date;
  raw?: WebResult[];
}

/** Demo fixtures for the fictional .test merchants (clearly labeled as such). */
const FIXTURES: Record<string, Omit<MerchantReputation, "_id" | "checkedAt" | "mode">> = {
  "skybr1dge-deals.test": {
    reputation: "bad",
    reason: "Demo fixture: forum posts report fake 'identity verification' gift-card charges after flight bookings on this site.",
    sources: [
      { url: "https://example.org/fixture/skybr1dge-deals-scam-reports", title: "[demo fixture] skybr1dge-deals scam reports" },
      { url: "https://example.org/fixture/travel-gift-card-fraud", title: "[demo fixture] Travel gift-card verification fraud" },
    ],
  },
  "skybr1dge-travel.test": {
    reputation: "bad",
    reason: "Demo fixture: new domain registered last week; same page template as a reported travel scam.",
    sources: [{ url: "https://example.org/fixture/skybr1dge-travel", title: "[demo fixture] skybr1dge-travel lookalike report" }],
  },
};

const SYSTEM = `You assess a merchant's reputation for a corporate payments risk team, from web search results.
${UNTRUSTED_RULE}
Reply "bad" only if the results contain specific reports of scams, fraud, fake charges, or warnings about THIS domain. "good" if reputable reviews exist. "neutral" if mixed. "unknown" if the results say nothing about this exact domain.`;

const SCHEMA = {
  type: "object",
  properties: {
    reputation: { type: "string", enum: ["good", "neutral", "bad", "unknown"] },
    reason: { type: "string" },
    sourceUrls: { type: "array", items: { type: "string" } },
  },
  required: ["reputation", "reason", "sourceUrls"],
  additionalProperties: false,
};

async function liveLookup(domain: string): Promise<Omit<MerchantReputation, "_id" | "checkedAt" | "mode">> {
  const [a, b] = await Promise.all([youSearch(`${domain} scam`), youSearch(`${domain} reviews fraud`)]);
  const seen = new Set<string>();
  const results = [...a, ...b].filter((r) => r.url && !seen.has(r.url) && seen.add(r.url)).slice(0, 8);
  if (!results.length) return { reputation: "unknown", reason: "You.com returned no results for this domain.", sources: [], raw: [] };
  const listing = results
    .map((r, i) => `[${i + 1}] ${r.title}\n${r.url}\n${r.description}\n${r.snippets.join(" … ")}`)
    .join("\n\n");
  const verdict = await generateJSON<{ reputation: Reputation; reason: string; sourceUrls: string[] }>(
    `Merchant domain: ${domain}\n\nWeb search results:\n${untrusted(listing)}\n\nReturn JSON { "reputation", "reason" (one sentence), "sourceUrls" (the URLs that support it) }.`,
    SCHEMA,
    { system: SYSTEM },
  );
  const urls = new Set(verdict.sourceUrls);
  return {
    reputation: verdict.reputation,
    reason: verdict.reason,
    sources: results.filter((r) => urls.has(r.url)).map((r) => ({ url: r.url, title: r.title })),
    raw: results,
  };
}

/** Cached lookup. `.test` domains use fixtures unless forceLive. */
export async function merchantReputation(
  c: Collections,
  domainIn: string,
  opts: { forceLive?: boolean; refresh?: boolean } = {},
): Promise<MerchantReputation> {
  const domain = domainIn.toLowerCase().trim();
  const col = c.db.collection<MerchantReputation>("merchant_reputation");
  if (!opts.refresh) {
    const cached = await col.findOne({ _id: domain });
    if (cached) return cached;
  }
  let rec: MerchantReputation;
  if (domain.endsWith(".test") && !opts.forceLive) {
    const f = FIXTURES[domain] ?? { reputation: "unknown" as const, reason: "Demo fixture: no web presence (fictional .test domain).", sources: [] };
    rec = { _id: domain, ...f, mode: "fixture", checkedAt: new Date() };
  } else {
    const res = await withIntegration("youcom", {
      configured: youConfigured(),
      timeoutMs: 15000,
      live: () => liveLookup(domain),
      mock: () => ({ reputation: "unknown" as const, reason: "You.com unavailable; reputation not checked.", sources: [] }),
    });
    rec = { _id: domain, ...res.value, mode: res.mode === "live" ? "live" : "mock", checkedAt: new Date() };
    if (res.mode !== "live") return rec; // don't cache failures
  }
  await col.replaceOne({ _id: domain }, rec, { upsert: true });
  return rec;
}

/** L2 enricher: unknown domains only. */
export function reputationEnricher(c: Collections, knownDomains: Set<string>): Enricher {
  return {
    name: "Merchant reputation (You.com)",
    layer: "L2",
    run: async ({ req, config }) => {
      const domain = req.merchant.domain.toLowerCase();
      if (knownDomains.has(domain)) return [];
      return reputationSignals(await merchantReputation(c, domain), config ?? RISK_CONFIG);
    },
  };
}

/** Pure: reputation record → signals. */
export function reputationSignals(rep: MerchantReputation, cfg: { points: { BAD_REPUTATION: number } }): Signal[] {
  if (rep.reputation === "bad") {
    return [
      {
        layer: "L2",
        code: "BAD_REPUTATION",
        severity: "high",
        points: cfg.points.BAD_REPUTATION,
        message: `Web reputation of ${rep._id} is bad: ${rep.reason}`,
        evidence: rep.sources.map((s) => `${s.title} — ${s.url}`).join("\n") || undefined,
        links: rep.sources.map((s) => ({ label: s.title, href: s.url })),
        source: `youcom/${rep.mode}`,
      },
    ];
  }
  if (rep.mode === "mock") {
    return [{ layer: "L2", code: "ENRICHMENT_DEGRADED", severity: "info", points: 0, message: rep.reason, source: "youcom" }];
  }
  return [];
}
