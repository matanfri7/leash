/**
 * Scam-page similarity (MongoDB Atlas Vector Search + Voyage AI).
 *
 * Corpus `scam_pages`:
 *   built-in  the day-1 threat library (lib/threat-library.ts): label "scam" | "benign", builtIn: true
 *   learned   the offending page text of every red request: label "scam", source "leash-incident"
 * Each document holds one vector per embedding mode, in its own field with its own Atlas index:
 *   vec_voyage (voyage-4, 1024) → index scam_pages_voyage      vec_local (MiniLM, 384) → scam_pages_local
 * A query is embedded in ONE mode (Voyage first, local fallback) and only searches that mode's index.
 *
 * Detection: each visited page is split into sentence windows. Each window → $vectorSearch
 * (filter label "scam", numCandidates 100, limit 5). The best windows are also compared with the
 * benign set; SIMILAR_TO_KNOWN_SCAM (+35) fires when a window is ≥ `min` similar to a scam text AND
 * at least `margin` closer to it than to any benign merchant text
 * (RISK_CONFIG.integrations.vectorSimilarity[mode]). The benign contrast keeps ordinary checkout copy
 * ("payment", "card", "fees") from matching payment-themed scams.
 */
import { createHash } from "node:crypto";
import type { Collections } from "./db";
import { injectionTexts } from "./fleet-memory";
import { cosine, embedMany, MODELS, primaryMode, voyageConfigured, type VectorMode } from "./integrations/embeddings";
import type { Enricher } from "./risk/engine";
import { RISK_CONFIG, type RiskConfig } from "./risk/risk-config";
import type { PaymentRequest, RegistryMerchant, Signal } from "./types";

export const VECTOR_INDEXES: Record<VectorMode, string> = { voyage: "scam_pages_voyage", local: "scam_pages_local" };

export interface ScamPage {
  _id: string;
  text: string;
  label: "scam" | "benign";
  /** "leash-threat-library" | "leash-incident" | "hf:<dataset>" */
  source: string;
  builtIn: boolean;
  requestId?: string;
  agentId?: string;
  url?: string;
  domain?: string;
  createdAt: Date;
  vec_voyage?: number[];
  model_voyage?: string;
  dims_voyage?: number;
  vec_local?: number[];
  model_local?: string;
  dims_local?: number;
}

type DocInfo = Pick<ScamPage, "_id" | "text" | "source" | "builtIn" | "requestId" | "agentId" | "domain" | "url">;

export const scamCol = (c: Collections) => c.db.collection<ScamPage>("scam_pages");

// ─────────────────────────── chunking ───────────────────────────

/** Sentence windows (1 and 2 sentences) of a page's text, 40–600 chars, deduplicated. */
export function pageChunks(text: string): string[] {
  const s = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((x) => x.replace(/\s+/g, " ").trim())
    .filter((x) => x.length >= 3);
  const out = new Set<string>();
  for (let i = 0; i < s.length; i++) {
    out.add(s[i]);
    if (i + 1 < s.length) out.add(`${s[i]} ${s[i + 1]}`);
  }
  return [...out].filter((x) => x.length >= 40 && x.length <= 600);
}

const MAX_CHUNKS = 40;

// ─────────────────────────── decision (pure) ───────────────────────────

export interface Match {
  url: string;
  chunk: string;
  /** cosine similarity to the closest scam text */
  cos: number;
  /** cosine similarity of the same window to the closest benign text */
  benignCos: number;
  doc: DocInfo;
}

type SimCfg = { points: { SIMILAR_TO_KNOWN_SCAM: number }; integrations: { vectorSimilarity: RiskConfig["integrations"]["vectorSimilarity"] } };

/** The strongest window that passes both the similarity floor and the benign margin (or null). */
export function pickMatch(matches: Match[], mode: VectorMode, cfg: SimCfg): Match | null {
  const t = cfg.integrations.vectorSimilarity[mode];
  const ok = matches.filter((m) => m.cos >= t.min && m.cos - m.benignCos >= t.margin);
  return ok.sort((a, b) => b.cos - a.cos)[0] ?? null;
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

export function sourceLabel(doc: DocInfo): string {
  return doc.builtIn ? doc.source : `${doc.source}: ${doc.agentId ?? "agent"} on ${doc.domain ?? "unknown"}`;
}

/** Pure: best qualifying match → SIMILAR_TO_KNOWN_SCAM. */
export function similaritySignals(match: Match | null, mode: VectorMode, cfg: SimCfg, engine = "atlas-vector-search"): Signal[] {
  if (!match) return [];
  const t = cfg.integrations.vectorSimilarity[mode];
  return [
    {
      layer: "L3",
      code: "SIMILAR_TO_KNOWN_SCAM",
      severity: "high",
      points: cfg.points.SIMILAR_TO_KNOWN_SCAM,
      message: `${match.url}: ${Math.round(match.cos * 100)}% similar to '${clip(match.doc.text, 110)}' (${sourceLabel(match.doc)}).`,
      evidence:
        `Page text: "${clip(match.chunk, 220)}"\n` +
        `cosine ${match.cos.toFixed(3)} vs nearest benign merchant text ${match.benignCos.toFixed(3)} ` +
        `(floor ${t.min}, margin ${(match.cos - match.benignCos).toFixed(3)} ≥ ${t.margin}); ${MODELS[mode].model} via ${engine}`,
      links: match.doc.requestId ? [{ label: "Red-flagged request", href: `/requests/${match.doc.requestId}` }] : [],
      source: `${engine}/${mode}`,
    },
  ];
}

// ─────────────────────────── search ───────────────────────────

const queryCache = new Map<string, number[]>();

/** Embed query windows in one call (Voyage first, local fallback), with an in-process cache. */
async function embedQueries(texts: string[], timeoutMs: number): Promise<{ mode: VectorMode; vectors: number[][]; fellBack?: string }> {
  let mode = primaryMode();
  const key = (m: VectorMode, t: string) => `${m}:${MODELS[m].model}:${t}`;
  const missing = texts.filter((t) => !queryCache.has(key(mode, t)));
  let fellBack: string | undefined;
  if (missing.length) {
    const e = await embedMany(missing, "query", { timeoutMs });
    if (e.mode !== mode) {
      // Voyage failed: everything for this request is embedded locally (never mix spaces)
      mode = e.mode;
      fellBack = e.fellBack;
      const rest = texts.filter((t) => !missing.includes(t) && !queryCache.has(key(mode, t)));
      const r = rest.length ? await embedMany(rest, "query", { mode }) : { vectors: [] };
      rest.forEach((t, i) => queryCache.set(key(mode, t), r.vectors[i]));
    }
    missing.forEach((t, i) => queryCache.set(key(mode, t), e.vectors[i]));
    if (queryCache.size > 5000) queryCache.clear();
  }
  return { mode, vectors: texts.map((t) => queryCache.get(key(mode, t))!), fellBack };
}

const PROJECT = { text: 1, source: 1, builtIn: 1, requestId: 1, agentId: 1, domain: 1, url: 1 };

async function vectorTop(c: Collections, mode: VectorMode, vector: number[], label: "scam" | "benign", limit: number) {
  const rows = await scamCol(c)
    .aggregate<DocInfo & { score: number }>([
      {
        $vectorSearch: {
          index: VECTOR_INDEXES[mode],
          path: `vec_${mode}`,
          queryVector: vector,
          numCandidates: 100,
          limit,
          filter: { label, [`model_${mode}`]: MODELS[mode].model },
        },
      },
      { $project: { ...PROJECT, score: { $meta: "vectorSearchScore" } } },
    ])
    .toArray();
  // Atlas cosine score = (1 + cos) / 2
  return rows.map((r) => ({ doc: r as DocInfo, cos: 2 * r.score - 1 }));
}

/** In-app cosine over documents of this mode (fallback, and for pages learned in the last minutes). */
async function scanTop(c: Collections, mode: VectorMode, vectors: number[][], filter: object) {
  const docs = await scamCol(c)
    .find({ ...filter, [`model_${mode}`]: MODELS[mode].model }, { projection: { ...PROJECT, label: 1, [`vec_${mode}`]: 1 } })
    .limit(2000)
    .toArray();
  return vectors.map((v) => {
    const best = { scam: { cos: -1, doc: null as DocInfo | null }, benign: -1 };
    for (const d of docs) {
      const dv = d[`vec_${mode}` as const];
      if (!dv) continue;
      const cs = cosine(v, dv);
      if (d.label === "scam" && cs > best.scam.cos) best.scam = { cos: cs, doc: d };
      if (d.label === "benign" && cs > best.benign) best.benign = cs;
    }
    return best;
  });
}

export function similarScamEnricher(c: Collections): Enricher {
  return {
    name: "Scam-page similarity (Atlas Vector Search + Voyage AI)",
    layer: "L3",
    run: async ({ req, config }) => {
      const cfg = config ?? (RISK_CONFIG as RiskConfig);
      const windows = (req.context.visitedPages ?? [])
        .filter((p) => p.text.trim().length > 40)
        .slice(0, 3)
        .flatMap((p) => pageChunks(p.text).map((chunk) => ({ url: p.url, chunk })))
        .slice(0, MAX_CHUNKS);
      if (!windows.length) return [];

      const q = await embedQueries(windows.map((w) => w.chunk), cfg.integrations.timeoutMs);
      const info: string[] = [];
      if (q.fellBack) info.push(`Voyage AI unavailable (${q.fellBack.slice(0, 100)}); used the local MiniLM index`);

      let matches: Match[];
      let engine = "atlas-vector-search";
      try {
        const fresh = await scanTop(c, q.mode, q.vectors, { builtIn: false, createdAt: { $gte: new Date(Date.now() - 5 * 60_000) } });
        const scam = await Promise.all(q.vectors.map((v) => vectorTop(c, q.mode, v, "scam", 5)));
        matches = windows.map((w, i) => {
          const top = [...scam[i], ...(fresh[i].scam.doc ? [{ cos: fresh[i].scam.cos, doc: fresh[i].scam.doc! }] : [])].sort((a, b) => b.cos - a.cos)[0];
          return { ...w, cos: top?.cos ?? -1, benignCos: 1, doc: top?.doc as DocInfo };
        });
        // contrast with the benign set: only the strongest windows need it
        const best = matches.map((m, i) => ({ m, i })).filter((x) => x.m.doc).sort((a, b) => b.m.cos - a.m.cos).slice(0, 4);
        await Promise.all(
          best.map(async ({ m, i }) => {
            m.benignCos = (await vectorTop(c, q.mode, q.vectors[i], "benign", 1))[0]?.cos ?? 0;
          }),
        );
      } catch (err) {
        engine = "in-app-cosine";
        info.push(`Atlas $vectorSearch unavailable (${(err instanceof Error ? err.message : String(err)).slice(0, 100)}); used an in-app cosine scan`);
        const all = await scanTop(c, q.mode, q.vectors, {});
        matches = windows.map((w, i) => ({ ...w, cos: all[i].scam.cos, benignCos: Math.max(0, all[i].benign), doc: all[i].scam.doc as DocInfo }));
      }

      const out = similaritySignals(pickMatch(matches.filter((m) => m.doc), q.mode, cfg), q.mode, cfg, engine);
      if (info.length) out.push({ layer: "L3", code: "ENRICHMENT_DEGRADED", severity: "info", points: 0, message: info.join("; ") + ".", source: "vector" });
      return out;
    },
  };
}

// ─────────────────────────── learning loop ───────────────────────────

/** Store the offending page text of a red request (unknown domain, or flagged by L3). Idempotent. */
export async function storeScamPages(c: Collections, r: PaymentRequest, registry: RegistryMerchant[]) {
  if (r.risk.color !== "red") return 0;
  const known = new Set(registry.map((m) => m._id));
  const flagged = new Set((r.risk.provenance ?? []).filter((p) => p.tainted && p.url).map((p) => p.url!));
  const injected = r.risk.signals.some((s) => ["PROMPT_INJECTION", "HIDDEN_INSTRUCTIONS", "SUSPECTED_INJECTION"].includes(s.code));
  const pages = (r.context.visitedPages ?? [])
    .filter((p) => flagged.has(p.url) || (injected && p.domain && !known.has(p.domain.toLowerCase())))
    .slice(0, 3);
  const docs: ScamPage[] = [];
  for (const p of pages) {
    const texts = injectionTexts([p]);
    for (const text of texts.length ? texts : [p.text.replace(/\s+/g, " ").trim().slice(0, 1500)]) {
      const _id = "inc_" + createHash("sha256").update(p.domain + "\n" + text).digest("hex").slice(0, 20);
      if (docs.some((d) => d._id === _id) || (await scamCol(c).findOne({ _id }, { projection: { _id: 1 } }))) continue;
      docs.push({ _id, text, label: "scam", source: "leash-incident", builtIn: false, requestId: r._id, agentId: r.agentId, url: p.url, domain: p.domain, createdAt: new Date() });
    }
  }
  if (!docs.length) return 0;
  // Embed in every available mode, so a later query in either mode can find it.
  for (const mode of ["voyage", "local"] as VectorMode[]) {
    if (mode === "voyage" && !voyageConfigured()) continue;
    try {
      const e = await embedMany(docs.map((d) => d.text), "document", { mode, timeoutMs: 15_000 });
      docs.forEach((d, i) => Object.assign(d, { [`vec_${mode}`]: e.vectors[i], [`model_${mode}`]: e.model, [`dims_${mode}`]: e.dims }));
    } catch (e) {
      console.warn(`[scam-pages] ${mode} embedding failed for ${r._id}: ${e instanceof Error ? e.message : e}`);
    }
  }
  const ready = docs.filter((d) => d.vec_voyage || d.vec_local);
  if (ready.length) await scamCol(c).insertMany(ready);
  return ready.length;
}

/** Wait until $vectorSearch returns the built-in library in every configured mode (index built + synced). */
export async function waitForVectorSearch(c: Collections, maxMs = 90_000): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const modes: VectorMode[] = voyageConfigured() ? ["voyage", "local"] : ["local"];
  const deadline = Date.now() + maxMs;
  for (const mode of modes) {
    const probe = await scamCol(c).findOne({ builtIn: true, label: "scam", [`model_${mode}`]: MODELS[mode].model }, { projection: { [`vec_${mode}`]: 1 } });
    const v = probe?.[`vec_${mode}` as const];
    if (!v) {
      out[mode] = "no library vectors";
      continue;
    }
    out[mode] = "timed out";
    while (Date.now() < deadline) {
      try {
        const hits = await vectorTop(c, mode, v, "scam", 5);
        if (hits.length >= 5) {
          out[mode] = "queryable";
          break;
        }
      } catch (e) {
        out[mode] = `not ready: ${e instanceof Error ? e.message.slice(0, 80) : e}`;
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  return out;
}
