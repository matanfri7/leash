/**
 * Local sentence embeddings: @xenova/transformers, Xenova/all-MiniLM-L6-v2 (384 dims, mean pooling,
 * L2-normalized). No API key; the model (~23 MB) downloads once from the Hugging Face hub.
 * Fallback (offline / model load failure): a deterministic hashed bag-of-words vector, flagged "mock".
 */
import { createHash } from "node:crypto";
import { RISK_CONFIG } from "../risk/risk-config";

export const EMBED_MODEL = "Xenova/all-MiniLM-L6-v2";
export const DIMS = RISK_CONFIG.integrations.vectorDims;

type Extractor = (text: string | string[], opts: { pooling: "mean"; normalize: boolean }) => Promise<{ data: Float32Array; dims: number[] }>;

const g = globalThis as unknown as { _leashExtractor?: Promise<Extractor> };

function extractor(): Promise<Extractor> {
  if (!g._leashExtractor) {
    g._leashExtractor = import("@xenova/transformers")
      .then(({ pipeline }) => pipeline("feature-extraction", EMBED_MODEL) as unknown as Promise<Extractor>)
      .catch((e) => {
        g._leashExtractor = undefined;
        throw e;
      });
  }
  return g._leashExtractor;
}

/** Start loading the model in the background (first request is then fast). */
export function warmEmbeddings() {
  extractor().catch(() => {});
}

function mockEmbedding(text: string): number[] {
  const v = new Array<number>(DIMS).fill(0);
  for (const w of text.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
    const h = createHash("md5").update(w).digest();
    v[h.readUInt16BE(0) % DIMS] += h[2] & 1 ? 1 : -1;
  }
  const n = Math.hypot(...v) || 1;
  return v.map((x) => x / n);
}

export interface Embedding {
  vector: number[];
  mode: "local-model" | "mock";
}

/** Embed text (truncated to ~2000 chars: MiniLM reads 256 tokens anyway). */
export async function embed(text: string): Promise<Embedding> {
  const input = text.replace(/\s+/g, " ").slice(0, 2000);
  try {
    const ex = await extractor();
    const out = await ex(input, { pooling: "mean", normalize: true });
    return { vector: Array.from(out.data), mode: "local-model" };
  } catch (e) {
    console.warn(`[embeddings] local model unavailable, using hashed fallback: ${e instanceof Error ? e.message : e}`);
    return { vector: mockEmbedding(input), mode: "mock" };
  }
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na * nb) || 1);
}
