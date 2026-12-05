import { connection } from "next/server";
import { handle } from "@/lib/http";
import { getRequestStatus } from "@/lib/payments";

/** Status of one payment request (agents poll this while held for review). */
export async function GET(_req: Request, ctx: RouteContext<"/api/requests/[id]">) {
  await connection();
  const { id } = await ctx.params;
  return handle(() => getRequestStatus(id));
}
