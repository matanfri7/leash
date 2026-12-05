import { cols } from "@/lib/db";
import { resetPolicy } from "@/lib/governance/policy";
import { handle } from "@/lib/http";

/** Drop all governance overrides (back to lib/risk/risk-config.ts defaults). */
export async function POST() {
  return handle(async () => resetPolicy(await cols()));
}
