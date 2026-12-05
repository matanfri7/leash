import { handle, readJson } from "@/lib/http";
import { setAgentFrozen } from "@/lib/payments";

/** Body: { freeze: boolean, reason?: string } */
export async function POST(req: Request, ctx: RouteContext<"/api/agents/[id]/freeze">) {
  const { id } = await ctx.params;
  return handle(async () => {
    const body = (await readJson(req)) as { freeze?: unknown; reason?: unknown };
    return setAgentFrozen(id, body?.freeze !== false, typeof body?.reason === "string" ? body.reason : undefined);
  });
}
