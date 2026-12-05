import { cols } from "@/lib/db";
import { verifyAuditLog } from "@/lib/governance/audit-log";
import { handle } from "@/lib/http";

/** Recompute the whole hash chain: { ok, events, head } or the first broken event. */
export async function POST() {
  return handle(async () => verifyAuditLog(await cols()));
}
