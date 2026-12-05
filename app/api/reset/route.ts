import { clearDemoRuns } from "@/app/api/demo/run/route";
import { cols } from "@/lib/db";
import { handle } from "@/lib/http";
import { seedDemo } from "@/lib/seed";

/**
 * Wipe and reseed engine demo data when Mongo is up.
 * Without Mongo (Vercel / local demo), return ok so the client can reset its fleet store.
 */
export async function POST() {
  return handle(async () => {
    clearDemoRuns();
    try {
      const seeded = await seedDemo(await cols());
      return { ok: true, mode: "engine" as const, seeded };
    } catch (err) {
      console.warn("[reset] Mongo unavailable; client should reset demo fleet", err instanceof Error ? err.message : err);
      return { ok: true, mode: "demo" as const, seeded: false };
    }
  });
}
