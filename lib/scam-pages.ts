/**
 * Scam-page similarity (sponsor: MongoDB Atlas Vector Search).
 * Pages from red-flagged requests are embedded locally (MiniLM, 384 dims) and stored in
 * `scam_pages`. Every new request's visited pages are embedded and searched with $vectorSearch;
 * cosine similarity ≥ 0.85 → SIMILAR_TO_KNOWN_SCAM (+35).
 * If $vectorSearch is unavailable (no Atlas / index not built yet), an in-app cosine scan runs
 * instead and an info signal says so.
 */
import { createHash } from "node:crypto";
import type { Collections } from "./db";
import { cosine, embed, EMBED_MODEL } from "./integrations/embeddings";
import type { Enricher } from "./risk/engine";
import { RISK_CONFIG } from "./risk/risk-config";
import type { PaymentRequest, RegistryMerchant, Signal } from "./types";

export const VECTOR_INDEX = "scam_pages_vector";

export interface ScamPage {
  _id: string;
  url: string;
  domain: string;
  requestId: string;
  agentId: string;
  text: string;
  embedding: number[];
  embeddingMode: "local-model" | "mock";
  model: string;
  seenAt: Date;
}

const col = (c: Collections) => c.db.collection<ScamPage>("scam_pages");

/** Store the suspicious pages of a red request (unknown domain, or flagged by L3). Idempotent. */
export async function storeScamPages(c: Collections, r: PaymentRequest, registry: RegistryMerchant[]) {
  if (r.risk.color !== "red") return 0;
  const known = new Set(registry.map((m) => m._id));
  const flagged = new Set((r.risk.provenance ?? []).filter((p) => p.tainted && p.url).map((p) => p.url!));
  const injected = r.risk.signals.some((s) => ["PROMPT_INJECTION", "HIDDEN_INSTRUCTIONS", "SUSPECTED_INJECTION"].includes(s.code));
  const pages = (r.context.visitedPages ?? []).filter(
    (p) => flagged.has(p.url) || (injected && p.domain && !known.has(p.domain.toLowerCase())),
  );
  let n = 0;
  for (const p of pages.slice(0, 3)) {
    const _id = createHash("sha256").update(p.domain + "\n" + p.text).digest("hex").slice(0, 24);
    if (await col(c).findOne({ _id }, { projection: { _id: 1 } })) continue;
    const e = await embed(p.text);
    await col(c).insertOne({
      _id, url: p.url, domain: p.domain, requestId: r._id, agentId: r.agentId, text: p.text.slice(0, 4000),
      embedding: e.vector, embeddingMode: e.mode, model: EMBED_MODEL, seenAt: new Date(),
    });
    n++;
  }
  return n;
}

export interface Hit {
  page: Pick<ScamPage, "_id" | "url" | "domain" | "requestId" | "agentId" | "seenAt">;
  cos: number;
}

async function vectorSearch(c: Collections, vector: number[]): Promise<Hit[]> {
  const rows = await col(c)
    .aggregate<ScamPage & { score: number }>([
      { $vectorSearch: { index: VECTOR_INDEX, path: "embedding", queryVector: vector, numCandidates: 100, limit: 3 } },
      { $project: { url: 1, domain: 1, requestId: 1, agentId: 1, seenAt: 1, score: { $meta: "vectorSearchScore" } } },
    ])
    .toArray();
  // Atlas cosine score = (1 + cos) / 2
  return rows.map((r) => ({ page: r, cos: 2 * r.score - 1 }));
}

async function scanSearch(c: Collections, vector: number[], since?: Date): Promise<Hit[]> {
  const rows = await col(c).find(since ? { seenAt: { $gte: since } } : {}).sort({ seenAt: -1 }).limit(300).toArray();
  return rows
    .map((r) => ({ page: r, cos: cosine(vector, r.embedding) }))
    .sort((a, b) => b.cos - a.cos)
    .slice(0, 3);
}

/** Pure: best match → SIMILAR_TO_KNOWN_SCAM if cosine ≥ the configured threshold (0.85). */
export function similaritySignals(
  url: string,
  hit: Hit,
  cfg: { points: { SIMILAR_TO_KNOWN_SCAM: number }; integrations: { vectorSimilarity: number } },
  source: string,
): Signal[] {
  if (hit.cos < cfg.integrations.vectorSimilarity) return [];
  return [
    {
      layer: "L3",
      code: "SIMILAR_TO_KNOWN_SCAM",
      severity: "high",
      points: cfg.points.SIMILAR_TO_KNOWN_SCAM,
      message: `${url} is ${Math.round(hit.cos * 100)}% similar to a page from a red-flagged request (${hit.page.domain}).`,
      evidence: `cosine ${hit.cos.toFixed(3)} vs ${hit.page.url} seen ${new Date(hit.page.seenAt).toISOString().slice(0, 19)}Z by ${hit.page.agentId} (${EMBED_MODEL})`,
      links: [{ label: "Red-flagged request", href: `/requests/${hit.page.requestId}` }],
      source,
    },
  ];
}

export function similarScamEnricher(c: Collections): Enricher {
  return {
    name: "Scam-page similarity (Atlas Vector Search)",
    layer: "L3",
    run: async ({ req, config }) => {
      const cfg = config ?? RISK_CONFIG;
      const pages = (req.context.visitedPages ?? []).filter((p) => p.text.trim().length > 40).slice(0, 3);
      if (!pages.length || !(await col(c).estimatedDocumentCount())) return [];
      const out: Signal[] = [];
      let degraded: string | null = null;
      let best: { url: string; hit: Hit } | null = null;
      for (const p of pages) {
        const e = await embed(p.text);
        let hits: Hit[];
        try {
          // Atlas vector indexes are eventually consistent: pages stored in the last few minutes may
          // not be searchable yet, so they are also compared in-app.
          const [indexed, fresh] = await Promise.all([
            vectorSearch(c, e.vector),
            scanSearch(c, e.vector, new Date(Date.now() - 5 * 60_000)),
          ]);
          hits = [...indexed, ...fresh].sort((a, b) => b.cos - a.cos);
        } catch (err) {
          degraded = err instanceof Error ? err.message : String(err);
          hits = await scanSearch(c, e.vector);
        }
        if (e.mode === "mock") degraded = degraded ?? "local embedding model unavailable (hashed fallback)";
        const top = hits[0];
        if (top && (!best || top.cos > best.hit.cos)) best = { url: p.url, hit: top };
      }
      if (best) out.push(...similaritySignals(best.url, best.hit, cfg, degraded ? "vector/in-app" : "atlas-vector-search"));
      if (degraded) {
        out.push({ layer: "L3", code: "ENRICHMENT_DEGRADED", severity: "info", points: 0, message: `Atlas $vectorSearch unavailable (${degraded.slice(0, 120)}); used an in-app cosine scan.`, source: "vector" });
      }
      return out;
    },
  };
}
