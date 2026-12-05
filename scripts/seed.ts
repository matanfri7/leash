import "../lib/load-env";
import { closeDb, cols } from "../lib/db";
import { seedDemo } from "../lib/seed";

async function main() {
  const result = await seedDemo(await cols());
  console.log("Seeded Leash demo data:", result);
  await closeDb();
}

main().catch(async (err) => {
  console.error("Seed failed:", err instanceof Error ? err.message : err);
  console.error("Is MongoDB reachable? Set MONGODB_URI in .env.local, or run `npm run db:local`.");
  await closeDb().catch(() => {});
  process.exit(1);
});
