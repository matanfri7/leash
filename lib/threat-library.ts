/**
 * Day-1 threat library: agent-targeted injections / scam-checkout texts (label "scam") and ordinary
 * merchant copy (label "benign", used as the contrast set), loaded into `scam_pages` on every reset.
 * Texts: data/threat-library.json. Vectors are cached per model in data/threat-library.vectors.json,
 * so a reset never re-embeds; only texts missing from the cache are embedded (input_type "document").
 * The injection regexes (lib/risk/l3-manipulation.ts INJECTION_PATTERNS) are the other half of the
 * built-in library.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Collections } from "./db";
import { embedMany, MODELS, voyageConfigured, type VectorMode } from "./integrations/embeddings";
import { scamCol, type ScamPage } from "./scam-pages";

const DATA = path.join(process.cwd(), "data");
const LIB_FILE = path.join(DATA, "threat-library.json");
const CACHE_FILE = path.join(DATA, "threat-library.vectors.json");
export const LIBRARY_SOURCE = "leash-threat-library";

type Cache = Partial<Record<VectorMode, { model: string; dims: number; vectors: Record<string, number[]> }>>;

export interface LibraryEntry {
  _id: string;
  text: string;
  label: "scam" | "benign";
}

export function libraryEntries(): LibraryEntry[] {
  const lib = JSON.parse(readFileSync(LIB_FILE, "utf8")) as { scam: string[]; benign: string[] };
  const entry = (label: LibraryEntry["label"]) => (text: string) => ({
    _id: "lib_" + createHash("sha256").update(label + "\n" + text).digest("hex").slice(0, 20),
    text,
    label,
  });
  return [...lib.scam.map(entry("scam")), ...lib.benign.map(entry("benign"))];
}

function readCache(): Cache {
  return existsSync(CACHE_FILE) ? (JSON.parse(readFileSync(CACHE_FILE, "utf8")) as Cache) : {};
}

/** Fill the vector cache for one mode (embeds only what is missing). Returns how many were embedded. */
async function fillCache(cache: Cache, mode: VectorMode, entries: LibraryEntry[]): Promise<number> {
  const { model, dims } = MODELS[mode];
  if (cache[mode]?.model !== model || cache[mode]?.dims !== dims) cache[mode] = { model, dims, vectors: {} };
  const slot = cache[mode]!;
  const missing = entries.filter((e) => !slot.vectors[e._id]);
  if (!missing.length) return 0;
  const out = await embedMany(missing.map((e) => e.text), "document", { mode, timeoutMs: 30_000 });
  missing.forEach((e, i) => (slot.vectors[e._id] = out.vectors[i].map((x) => Math.round(x * 1e6) / 1e6)));
  return missing.length;
}

/** The cached library vectors for one mode (used by the offline test suite). */
export function cachedLibrary(mode: VectorMode): { entry: LibraryEntry; vector: number[] }[] {
  const slot = readCache()[mode];
  if (!slot || slot.model !== MODELS[mode].model) return [];
  return libraryEntries().flatMap((entry) => (slot.vectors[entry._id] ? [{ entry, vector: slot.vectors[entry._id] }] : []));
}

/**
 * Upsert the built-in library into scam_pages (only documents that are new or whose vectors changed,
 * so the Atlas vector index isn't churned on every reset) and drop built-ins no longer in the file.
 */
export async function loadThreatLibrary(c: Collections) {
  const entries = libraryEntries();
  const cache = readCache();
  const embedded: Record<string, number | string> = {};
  for (const mode of ["voyage", "local"] as VectorMode[]) {
    if (mode === "voyage" && !voyageConfigured()) {
      embedded[mode] = "not configured";
      continue;
    }
    try {
      embedded[mode] = await fillCache(cache, mode, entries);
    } catch (e) {
      embedded[mode] = `failed: ${e instanceof Error ? e.message.slice(0, 120) : e}`;
    }
  }
  if (Object.values(embedded).some((v) => typeof v === "number" && v > 0)) {
    try {
      writeFileSync(CACHE_FILE, JSON.stringify(cache));
    } catch {
      /* read-only deploy: vectors still go to the DB */
    }
  }

  const col = scamCol(c);
  const existing = new Map((await col.find({ builtIn: true }, { projection: { model_voyage: 1, model_local: 1 } }).toArray()).map((d) => [d._id, d]));
  const now = new Date();
  let written = 0;
  for (const e of entries) {
    const doc: ScamPage = { _id: e._id, text: e.text, label: e.label, source: LIBRARY_SOURCE, builtIn: true, createdAt: now };
    for (const mode of ["voyage", "local"] as VectorMode[]) {
      const v = cache[mode]?.vectors[e._id];
      if (v) Object.assign(doc, { [`vec_${mode}`]: v, [`model_${mode}`]: cache[mode]!.model, [`dims_${mode}`]: cache[mode]!.dims });
    }
    const old = existing.get(e._id);
    if (old && old.model_voyage === doc.model_voyage && old.model_local === doc.model_local) continue;
    await col.replaceOne({ _id: e._id }, doc, { upsert: true });
    written++;
  }
  const removed = (await col.deleteMany({ builtIn: true, source: LIBRARY_SOURCE, _id: { $nin: entries.map((e) => e._id) } })).deletedCount;
  return {
    scam: entries.filter((e) => e.label === "scam").length,
    benign: entries.filter((e) => e.label === "benign").length,
    written,
    removed,
    embedded,
  };
}
