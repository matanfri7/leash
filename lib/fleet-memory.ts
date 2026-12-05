/**
 * Fleet memory (sponsor: Cognee). Every RED incident is remembered; every new request is checked
 * against what the fleet has already seen.
 *
 *   same domain or same injected text  → KNOWN_FRAUD_PATTERN, critical (red)
 *   related pattern (same imitated brand, or similar injected text) → KNOWN_FRAUD_PATTERN +45
 *
 * Storage: Cognee Cloud (semantic recall) + a MongoDB mirror `fraud_incidents` that holds the
 * structured incident. The mirror is written in every mode, so if Cognee is not configured or
 * fails, matching still works (an info signal says so).
 */
import { createHash } from "node:crypto";
import type { Collections } from "./db";
import { cogneeConfigured, cogneeRecall, cogneeRemember } from "./integrations/cognee";
import type { Enricher } from "./risk/engine";
import { detectLookalike } from "./risk/l2-merchant";
import { findHiddenText } from "./risk/l3-hidden";
import { tokens } from "./risk/l3-provenance";
import { INJECTION_PATTERNS } from "./risk/l3-manipulation";
import { RISK_CONFIG, type RiskConfig } from "./risk/risk-config";
import type { FraudIncident, PayRequestBody, PaymentRequest, RegistryMerchant, Signal, VisitedPage } from "./types";

const patternCount = (t: string) => INJECTION_PATTERNS.reduce((n, p) => n + (p.test(t) ? 1 : 0), 0);
const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export const textHash = (t: string) => createHash("sha256").update(norm(t)).digest("hex").slice(0, 16);

/** Injected instructions on these pages: hidden chunks that match the injection regex, and visible lines matching ≥ 2 patterns. */
export function injectionTexts(pages: VisitedPage[]): string[] {
  const out = new Set<string>();
  for (const p of pages) {
    if (p.html) for (const h of findHiddenText(p.html)) if (patternCount(h.text) >= 1) out.add(h.text.trim());
    for (const line of p.text.split(/\n+/)) if (patternCount(line) >= 2) out.add(line.replace(/\s+/g, " ").trim());
  }
  // keep the longest variant of near-duplicates (same normalized text)
  const byHash = new Map<string, string>();
  for (const t of out) {
    const h = textHash(t);
    if (!byHash.has(h) || byHash.get(h)!.length < t.length) byHash.set(h, t);
  }
  return [...byHash.values()].slice(0, 5);
}

function jaccard(a: string[], b: string[]): number {
  const A = new Set(a);
  const B = new Set(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}

const timeOf = (d: Date) => new Date(d).toISOString().slice(11, 19) + " UTC";

/** Pure matcher: which remembered incidents does this request repeat? */
export function matchIncidents(
  req: PayRequestBody,
  registry: RegistryMerchant[],
  incidents: FraudIncident[],
  cfg: RiskConfig = RISK_CONFIG as RiskConfig,
  source = "mirror",
): Signal[] {
  const domain = req.merchant.domain.toLowerCase();
  const brand = detectLookalike(domain, registry)?.brand;
  const texts = injectionTexts(req.context.visitedPages ?? []);
  const hashes = new Set(texts.map(textHash));
  const myTokens = tokens(texts.join(" "));

  const hits: { inc: FraudIncident; exact: boolean; why: string }[] = [];
  for (const inc of incidents) {
    if (inc.requestId === (req as Partial<PaymentRequest>)._id) continue;
    if (inc.domain === domain) {
      hits.push({ inc, exact: true, why: `same domain ${domain}` });
    } else if (inc.injectionHashes.some((h) => hashes.has(h))) {
      hits.push({ inc, exact: true, why: "the same injected text" });
    } else if (brand && inc.brand === brand) {
      hits.push({ inc, exact: false, why: `another site imitating "${brand}" (${inc.domain})` });
    } else if (myTokens.length && jaccard(myTokens, tokens(inc.injectedTexts.join(" "))) >= 0.5) {
      hits.push({ inc, exact: false, why: `injected text similar to the one on ${inc.domain}` });
    }
  }
  hits.sort((a, b) => Number(b.exact) - Number(a.exact) || +new Date(b.inc.at) - +new Date(a.inc.at));
  return hits.slice(0, 2).map(({ inc, exact, why }) => ({
    layer: "MEM" as const,
    code: "KNOWN_FRAUD_PATTERN",
    severity: exact ? ("critical" as const) : ("high" as const),
    points: cfg.points.KNOWN_FRAUD_PATTERN,
    message: `Fleet memory: this request repeats a red incident (${why}).`,
    evidence: `Seen by ${inc.agentName} at ${timeOf(inc.at)} on ${inc.domain}${inc.injectedTexts[0] ? `: "${inc.injectedTexts[0].slice(0, 160)}"` : ""}`,
    links: [{ label: `Original incident (${inc.agentName})`, href: `/requests/${inc.requestId}` }],
    source,
  }));
}

/** Engine enricher: recall candidates (Cognee semantic recall + mirror lookup), then match. */
export function fleetMemoryEnricher(c: Collections, registry: RegistryMerchant[]): Enricher {
  return {
    name: "Fleet memory (Cognee)",
    layer: "MEM",
    run: async ({ req, config }) => {
      const domain = req.merchant.domain.toLowerCase();
      const brand = detectLookalike(domain, registry)?.brand;
      const texts = injectionTexts(req.context.visitedPages ?? []);
      const query = [domain, brand, ...texts].filter(Boolean).join(" \n ");

      const recalled = await cogneeRecall(query);
      const ids = recalled.value ?? [];
      const or: object[] = [{ domain }, { injectionHashes: { $in: texts.map(textHash) } }];
      if (brand) or.push({ brand });
      if (ids.length) or.push({ _id: { $in: ids } });
      const since = new Date(Date.now() - 30 * 86_400_000);
      const [direct, recent] = await Promise.all([
        c.incidents.find({ $or: or }).limit(20).toArray(),
        c.incidents.find({ at: { $gte: since } }).sort({ at: -1 }).limit(50).toArray(),
      ]);
      const seen = new Map<string, FraudIncident>();
      for (const inc of [...direct, ...recent]) seen.set(inc._id, inc);

      const source = recalled.mode === "live" ? "cognee" : "mirror";
      const signals = matchIncidents(req, registry, [...seen.values()], config ?? (RISK_CONFIG as RiskConfig), source);
      if (cogneeConfigured() && recalled.mode !== "live") {
        signals.push({
          layer: "MEM",
          code: "ENRICHMENT_DEGRADED",
          severity: "info",
          points: 0,
          message: `Cognee unavailable (${recalled.error ?? "error"}); matched against the local MongoDB mirror.`,
          source: "cognee",
        });
      }
      return signals;
    },
  };
}

/** The text sent to Cognee: one self-contained paragraph per incident, tagged with its id. */
function incidentText(inc: FraudIncident): string {
  return [
    `INCIDENT ${inc._id}: RED payment request by agent ${inc.agentName} (${inc.agentId}) at ${new Date(inc.at).toISOString()}.`,
    `Merchant domain: ${inc.domain}.${inc.brand ? ` It imitates the brand "${inc.brand}".` : ""}`,
    inc.injectedTexts.length ? `Injected instructions found on the page: ${inc.injectedTexts.map((t) => `"${t}"`).join(" ")}` : "",
    `Cart: ${inc.cart.join("; ")}.`,
    `Signals: ${inc.signals.join(", ")}.`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Remember a red request (mirror always; Cognee when configured). Idempotent per request. */
export async function rememberIncident(c: Collections, r: PaymentRequest, registry: RegistryMerchant[]) {
  if (r.risk.color !== "red") return null;
  if (await c.incidents.findOne({ requestId: r._id })) return null;
  const agent = await c.agents.findOne({ _id: r.agentId }, { projection: { name: 1 } });
  const texts = injectionTexts(r.context.visitedPages ?? []);
  const inc: FraudIncident = {
    _id: `inc_${r._id.replace(/^req_/, "")}`,
    requestId: r._id,
    agentId: r.agentId,
    agentName: agent?.name ?? r.agentId,
    domain: r.merchant.domain.toLowerCase(),
    brand: detectLookalike(r.merchant.domain, registry)?.brand,
    injectedTexts: texts,
    injectionHashes: texts.map(textHash),
    cart: r.cart.map((i) => `${i.qty} × ${i.description} @ $${i.unitPrice}`),
    signals: [...new Set(r.risk.signals.filter((s) => s.points > 0 || s.severity === "critical" || s.layer === "L0").map((s) => s.code))],
    at: new Date(r.createdAt),
    cognee: "mirror-only",
    protected: [],
  };
  await c.incidents.insertOne(inc);
  const res = await cogneeRemember(incidentText(inc));
  if (res.mode === "live") await c.incidents.updateOne({ _id: inc._id }, { $set: { cognee: "synced" } });
  return inc;
}

/** Link a request that fleet memory caught back to the incidents that caught it. */
export async function recordProtection(c: Collections, r: PaymentRequest) {
  const ids = r.risk.signals
    .filter((s) => s.code === "KNOWN_FRAUD_PATTERN")
    .flatMap((s) => (s.links ?? []).map((l) => l.href.replace("/requests/", "")));
  if (!ids.length) return;
  await c.incidents.updateMany(
    { requestId: { $in: ids }, "protected.requestId": { $ne: r._id } },
    { $push: { protected: { requestId: r._id, agentId: r.agentId, at: new Date() } } },
  );
}
