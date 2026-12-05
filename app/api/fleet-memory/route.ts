import { connection } from "next/server";
import { cols } from "@/lib/db";
import { handle } from "@/lib/http";
import { cogneeConfigured } from "@/lib/integrations/cognee";

/** Remembered red incidents (Cognee + MongoDB mirror) and the requests they later caught. */
export async function GET() {
  await connection();
  return handle(async () => {
    const c = await cols();
    const incidents = await c.incidents.find({}).sort({ at: -1 }).limit(20).toArray();
    return { cognee: cogneeConfigured() ? "cloud" : "mirror-only (COGNEE_API_KEY not set)", incidents };
  });
}
