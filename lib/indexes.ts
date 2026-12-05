/**
 * Every MongoDB index Leash uses, in one place. Run by `npm run db:indexes`
 * (scripts/create-indexes.ts) and by /api/reset.
 */
import type { Collections } from "./db";
import { MODELS, type VectorMode } from "./integrations/embeddings";
import { RISK_CONFIG } from "./risk/risk-config";
import { VECTOR_INDEXES } from "./scam-pages";

const LEGACY_INDEX = "scam_pages_vector";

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
    db.collection("scam_pages").createIndex({ builtIn: 1, createdAt: -1 }),
  ]);
}

/**
 * Atlas Vector Search: one index per embedding mode (never mixed), each with filters on label and
 * model. Drops the pre-Voyage single index. With wait, polls until every index is queryable.
 */
export async function ensureVectorIndex(c: Collections, wait = false): Promise<string> {
  const col = c.db.collection("scam_pages");
  if (!(await c.db.listCollections({ name: "scam_pages" }).toArray()).length) await c.db.createCollection("scam_pages");
  const existing = (await col.listSearchIndexes().toArray().catch(() => null)) as { name: string; queryable?: boolean }[] | null;
  if (existing === null) return "search indexes unsupported here (not Atlas): in-app cosine fallback";
  if (existing.some((i) => i.name === LEGACY_INDEX)) await col.dropSearchIndex(LEGACY_INDEX).catch(() => {});
  const created: string[] = [];
  for (const mode of ["voyage", "local"] as VectorMode[]) {
    const name = VECTOR_INDEXES[mode];
    if (existing.some((i) => i.name === name)) continue;
    await col.createSearchIndex({ name, type: "vectorSearch", definition: vectorIndexDefinition(mode) });
    created.push(name);
  }
  if (!wait) return created.length ? `created ${created.join(", ")} (building)` : "exists";
  for (let i = 0; i < 36; i++) {
    const idx = (await col.listSearchIndexes().toArray()) as { name: string; queryable?: boolean }[];
    const pending = Object.values(VECTOR_INDEXES).filter((n) => !idx.find((x) => x.name === n)?.queryable);
    if (!pending.length) return "queryable";
    await new Promise((r) => setTimeout(r, 5000));
  }
  return "created, still building";
}

export function vectorIndexDefinition(mode: VectorMode) {
  return {
    fields: [
      { type: "vector", path: `vec_${mode}`, numDimensions: MODELS[mode].dims, similarity: "cosine" },
      { type: "filter", path: "label" },
      { type: "filter", path: `model_${mode}` },
    ],
  };
}
