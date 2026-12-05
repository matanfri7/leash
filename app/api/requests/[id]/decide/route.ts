import { handle, readJson } from "@/lib/http";
import { reviewRequest } from "@/lib/payments";

/** Human triage of a yellow / red request. Body: { action: "clear" | "flag" } */
export async function POST(req: Request, ctx: RouteContext<"/api/requests/[id]/decide">) {
  const { id } = await ctx.params;
  return handle(async () => {
    const body = (await readJson(req)) as { action?: unknown };
    return reviewRequest(id, body?.action);
  });
}
