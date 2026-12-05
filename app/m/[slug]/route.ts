import { connection } from "next/server";
import { merchantBySlug, renderMerchantHtml } from "@/lib/merchants";

/** Mock merchant storefronts (fictional brands), served as plain server-rendered HTML. */
export async function GET(_req: Request, ctx: RouteContext<"/m/[slug]">) {
  await connection();
  const { slug } = await ctx.params;
  const m = merchantBySlug(slug);
  if (!m) return new Response("Not found", { status: 404 });
  return new Response(renderMerchantHtml(m), {
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}
