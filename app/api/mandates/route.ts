import { handle, readJson } from "@/lib/http";
import { createMandate } from "@/lib/payments";

/** Body: { agentId, task, budget, allowedCategories[], expiresInHours?, createdBy? } */
export async function POST(req: Request) {
  return handle(async () => createMandate(await readJson(req)));
}
