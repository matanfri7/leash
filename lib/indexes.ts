/**
 * Every MongoDB index Leash uses, in one place. Run by `npm run db:indexes`
 * (scripts/create-indexes.ts) and by /api/reset.
 */
import type { Collections } from "./db";
import { DIMS } from "./integrations/embeddings";
import { RISK_CONFIG } from "./risk/risk-config";
import { VECTOR_INDEX } from "./scam-pages";

export async function createRegularIndexes(c: Collections) {
  const db = c.db;
  await Promise.all([
    c.requests.createIndex({ createdAt: -1 }),
    c.requests.createIndex({ agentId: 1, createdAt: -1 }),
    c.requests.createIndex({ "merchant.domain": 1, createdAt: -1 }),
    c.requests.createIndex({ "risk.color": 1, createdAt: -1 }),
    c.requests.createIndex({ fingerprint: 1, createdAt: -1 }), // L6 duplicate detection
    c.alerts.createIndex({ createdAt: -1 }),
    c.mandates.createIndex({ agentId: 1 }),
    c.incidents.createIndex({ domain: 1 }),
    c.incidents.createIndex({ injectionHashes: 1 }),
    c.incidents.createIndex({ brand: 1 }),
    c.incidents.createIndex({ at: -1 }),
    db.collection("merchant_reputation").createIndex(
      { checkedAt: 1 },
      { expireAfterSeconds: RISK_CONFIG.integrations.reputationTtlHours * 3600 },
    ),
    db.collection("scam_pages").createIndex({ seenAt: -1 }),
  ]);
}

/** Atlas Vector Search index on scam_pages.embedding (384-dim cosine). Skips if it exists. */
export async function ensureVectorIndex(c: Collections, wait = false): Promise<string> {
  const col = c.db.collection("scam_pages");
  if (!(await c.db.listCollections({ name: "scam_pages" }).toArray()).length) await c.db.createCollection("scam_pages");
  const existing = await col.listSearchIndexes(VECTOR_INDEX).toArray().catch(() => null);
  if (existing === null) return "search indexes unsupported here (not Atlas): in-app cosine fallback";
  if (!existing.length) {
    await col.createSearchIndex({
      name: VECTOR_INDEX,
      type: "vectorSearch",
      definition: {
        fields: [
          { type: "vector", path: "embedding", numDimensions: DIMS, similarity: "cosine" },
          { type: "filter", path: "domain" },
        ],
      },
    });
  }
  if (!wait) return existing.length ? "exists" : "created (building)";
  for (let i = 0; i < 36; i++) {
    const [idx] = (await col.listSearchIndexes(VECTOR_INDEX).toArray()) as { queryable?: boolean }[];
    if (idx?.queryable) return "queryable";
    await new Promise((r) => setTimeout(r, 5000));
  }
  return "created, still building";
}
