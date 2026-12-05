import { connection } from "next/server";
import { handle } from "@/lib/http";
import { getRequestDetail } from "@/lib/payments";

/** Full payment request (cart, signals, provenance, evidence) plus its agent and Intent Mandate. */
export async function GET(_req: Request, ctx: RouteContext<"/api/requests/[id]">) {
  await connection();
  const { id } = await ctx.params;
  return handle(() => getRequestDetail(id));
}
