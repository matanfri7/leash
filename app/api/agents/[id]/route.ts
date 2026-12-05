import { connection } from "next/server";
import { handle } from "@/lib/http";
import { getAgentDetail } from "@/lib/payments";

export async function GET(_req: Request, ctx: RouteContext<"/api/agents/[id]">) {
  await connection();
  const { id } = await ctx.params;
  return handle(() => getAgentDetail(id));
}
