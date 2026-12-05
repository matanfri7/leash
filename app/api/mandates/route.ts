import { handle, readJson } from "@/lib/http";
import { createMandate } from "@/lib/payments";

/** Create an AP2 Intent Mandate. Body: { agentId, task, budget, allowedCategories[], expiresInHours?, createdBy? } */
export async function POST(req: Request) {
  return handle(async () => createMandate(await readJson(req)));
}
