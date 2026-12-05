import { connection } from "next/server";
import { cols } from "@/lib/db";
import { getOverrides } from "@/lib/governance/config-store";
import { previewPolicy } from "@/lib/governance/policy";
import { handle, readJson } from "@/lib/http";
import { HttpError } from "@/lib/payments";

/** Current governance overrides and recent proposals. */
export async function GET() {
  await connection();
  return handle(async () => {
    const c = await cols();
    const [settings, proposals] = await Promise.all([
      getOverrides(c),
      c.db.collection("policy_proposals").find({}).sort({ createdAt: -1 }).limit(5).toArray(),
    ]);
    return { settings, proposals };
  });
}

/** Plain-English policy → proposed risk-config changes (diff). Nothing is applied. Body: { text } */
export async function POST(req: Request) {
  return handle(async () => {
    const body = (await readJson(req)) as { text?: unknown };
    if (typeof body.text !== "string") throw new HttpError(400, "text is required");
    try {
      return await previewPolicy(await cols(), body.text);
    } catch (e) {
      throw new HttpError(400, e instanceof Error ? e.message : String(e));
    }
  });
}
