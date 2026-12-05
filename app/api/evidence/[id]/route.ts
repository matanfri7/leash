import { connection } from "next/server";
import { readEvidence } from "@/lib/audit-trail";
import { cols } from "@/lib/db";

/**
 * Forensic audit trail of one request (Archil disk, or the local fallback).
 *   GET /api/evidence/:id             manifest (files + sha256)
 *   GET /api/evidence/:id?file=NAME   one file, always as text/plain (raw scam HTML is never rendered)
 */
export async function GET(req: Request, ctx: RouteContext<"/api/evidence/[id]">) {
  await connection();
  const { id } = await ctx.params;
  const file = new URL(req.url).searchParams.get("file") ?? undefined;
  const c = await cols();
  const r = await c.requests.findOne({ _id: id });
  if (!r) return Response.json({ error: "request not found" }, { status: 404 });
  if (!r.evidencePath) return Response.json({ error: "evidence not written yet" }, { status: 404 });
  try {
    const out = await readEvidence(r, file);
    if (!file) return Response.json({ evidencePath: r.evidencePath, ...out.manifest });
    return new Response(out.content, {
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'",
        "x-evidence-sha256-ok": String(out.intact),
      },
    });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 404 });
  }
}
