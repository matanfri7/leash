/**
 * Day-1 intelligence, step 1–2 of a reset: vector indexes → threat library (cached embeddings) →
 * wait until $vectorSearch is queryable. Usage: npm run threats:load
 */
import "../lib/load-env";
import { closeDb, cols } from "../lib/db";
import { createRegularIndexes, ensureVectorIndex } from "../lib/indexes";
import { waitForVectorSearch } from "../lib/scam-pages";
import { loadThreatLibrary } from "../lib/threat-library";

async function main() {
  const c = await cols();
  await createRegularIndexes(c);
  console.log("Vector indexes:", await ensureVectorIndex(c, true));
  console.log("Threat library:", await loadThreatLibrary(c));
  console.log("Vector search:", await waitForVectorSearch(c));
  await closeDb();
}

main().catch(async (e) => {
  console.error(e);
  await closeDb().catch(() => {});
  process.exit(1);
});
