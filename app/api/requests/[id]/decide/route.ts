import { handle, readJson } from "@/lib/http";
import { decideRequest } from "@/lib/payments";

/** Human approve / deny for a held request. Body: { action: "approve" | "deny" } */
export async function POST(req: Request, ctx: RouteContext<"/api/requests/[id]/decide">) {
  const { id } = await ctx.params;
  return handle(async () => {
    const body = (await readJson(req)) as { action?: unknown };
    return decideRequest(id, body?.action);
  });
}
