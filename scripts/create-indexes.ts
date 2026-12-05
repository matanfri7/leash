/** Create every index (regular, TTL, Atlas Vector Search). Usage: npm run db:indexes */
import "../lib/load-env";
import { closeDb, cols } from "../lib/db";
import { createRegularIndexes, ensureVectorIndex } from "../lib/indexes";

async function main() {
  const c = await cols();
  await createRegularIndexes(c);
  console.log("Regular + TTL indexes: ok");
  console.log("Vector indexes scam_pages_voyage + scam_pages_local:", await ensureVectorIndex(c, true));
  await closeDb();
}

main().catch(async (e) => {
  console.error(e);
  await closeDb().catch(() => {});
  process.exit(1);
});
