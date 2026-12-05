/**
 * Sentence embeddings, two vector spaces that are NEVER mixed:
 *   voyage  Voyage AI `voyage-4` (1024 dims), primary when VOYAGE_API_KEY is set.
 *           input_type "document" when storing, "query" when searching.
 *   local   @xenova/transformers Xenova/all-MiniLM-L6-v2 (384 dims, mean pooling, normalized),
 *           no key; used when Voyage is not configured or a Voyage call fails.
 * Every vector carries its mode + model; each mode has its own field and Atlas index
 * (see lib/scam-pages.ts), and a query only ever searches the index of its own mode.
 */

export type VectorMode = "voyage" | "local";
export type InputType = "document" | "query";

export const MODELS: Record<VectorMode, { model: string; dims: number }> = {
  voyage: { model: process.env.VOYAGE_MODEL || "voyage-4", dims: 1024 },
  local: { model: "Xenova/all-MiniLM-L6-v2", dims: 384 },
};

const VOYAGE_URL = "https://api.voyageai.com/v1/embeddings";
const MAX_CHARS = 4000;

export const voyageConfigured = () => !!process.env.VOYAGE_API_KEY;
/** The mode a fresh query is embedded in (before any fallback). */
export const primaryMode = (): VectorMode => (voyageConfigured() ? "voyage" : "local");

export interface Embedded {
  vectors: number[][];
  mode: VectorMode;
  model: string;
  dims: number;
  /** Set when the primary mode (Voyage) failed and the local model was used instead. */
  fellBack?: string;
}

const clean = (t: string) => t.replace(/\s+/g, " ").trim().slice(0, MAX_CHARS);

async function voyage(texts: string[], inputType: InputType, timeoutMs: number): Promise<number[][]> {
  const res = await fetch(VOYAGE_URL, {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.VOYAGE_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ model: MODELS.voyage.model, input: texts, input_type: inputType, output_dimension: MODELS.voyage.dims }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`Voyage HTTP ${res.status}: ${(await res.text()).slice(0, 160)}`);
  const body = (await res.json()) as { data: { embedding: number[]; index: number }[] };
  return body.data.sort((a, b) => a.index - b.index).map((d) => d.embedding);
}

type Extractor = (text: string | string[], opts: { pooling: "mean"; normalize: boolean }) => Promise<{ data: Float32Array; dims: number[] }>;
const g = globalThis as unknown as { _leashExtractor?: Promise<Extractor> };

function extractor(): Promise<Extractor> {
  if (!g._leashExtractor) {
    g._leashExtractor = import("@xenova/transformers")
      .then(({ pipeline }) => pipeline("feature-extraction", MODELS.local.model) as unknown as Promise<Extractor>)
      .catch((e) => {
        g._leashExtractor = undefined;
        throw e;
      });
  }
  return g._leashExtractor;
}

async function local(texts: string[]): Promise<number[][]> {
  const ex = await extractor();
  const out: number[][] = [];
  for (const t of texts) out.push(Array.from((await ex(t, { pooling: "mean", normalize: true })).data));
  return out;
}

/** Start loading the local model in the background (only needed when it is the active mode). */
export function warmEmbeddings() {
  if (!voyageConfigured()) extractor().catch(() => {});
}

/**
 * Embed texts. `mode` pins one vector space (throws if it is unavailable); without it, Voyage is
 * tried first and the local model is the fallback.
 */
export async function embedMany(
  texts: string[],
  inputType: InputType,
  opts: { mode?: VectorMode; timeoutMs?: number } = {},
): Promise<Embedded> {
  const input = texts.map(clean);
  const timeoutMs = opts.timeoutMs ?? 8000;
  const wrap = (mode: VectorMode, vectors: number[][], fellBack?: string): Embedded => ({ vectors, mode, ...MODELS[mode], fellBack });
  if (opts.mode === "local") return wrap("local", await local(input));
  if (opts.mode === "voyage") return wrap("voyage", await voyage(input, inputType, timeoutMs));
  if (!voyageConfigured()) return wrap("local", await local(input));
  try {
    return wrap("voyage", await voyage(input, inputType, timeoutMs));
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    console.warn(`[embeddings] Voyage failed, falling back to the local model: ${why}`);
    return wrap("local", await local(input), why);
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
