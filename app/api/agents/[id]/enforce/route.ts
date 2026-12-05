import { handle, readJson } from "@/lib/http";
import { setAgentEnforce } from "@/lib/payments";

/** Per-agent Enforce toggle. Body: { enforce: boolean }. On: red requests are blocked. */
export async function POST(req: Request, ctx: RouteContext<"/api/agents/[id]/enforce">) {
  const { id } = await ctx.params;
  return handle(async () => {
    const body = (await readJson(req)) as { enforce?: unknown };
    return setAgentEnforce(id, body?.enforce === true);
  });
}
