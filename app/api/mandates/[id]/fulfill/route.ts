import { handle } from "@/lib/http";
import { fulfillMandate } from "@/lib/payments";

/** The agent's finish() after a successful checkout marks its Intent Mandate fulfilled. */
export async function POST(_req: Request, ctx: RouteContext<"/api/mandates/[id]/fulfill">) {
  const { id } = await ctx.params;
  return handle(() => fulfillMandate(id));
}
