import { cols } from "@/lib/db";
import { handle } from "@/lib/http";
import { seedDemo } from "@/lib/seed";

/** Wipe and reseed all demo data (demo safety button). */
export async function POST() {
  return handle(async () => ({ ok: true, seeded: await seedDemo(await cols()) }));
}
