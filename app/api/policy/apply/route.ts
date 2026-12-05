import { cols } from "@/lib/db";
import { applyPolicy } from "@/lib/governance/policy";
import { handle, readJson } from "@/lib/http";
import { HttpError } from "@/lib/payments";

/** Apply a previewed proposal. Body: { proposalId, confirm: true } — refused without confirm. */
export async function POST(req: Request) {
  return handle(async () => {
    const body = (await readJson(req)) as { proposalId?: unknown; confirm?: unknown };
    if (typeof body.proposalId !== "string") throw new HttpError(400, "proposalId is required");
    try {
      return await applyPolicy(await cols(), body.proposalId, body.confirm === true);
    } catch (e) {
      throw new HttpError(409, e instanceof Error ? e.message : String(e));
    }
  });
}
