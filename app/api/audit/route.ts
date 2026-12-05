import { connection } from "next/server";
import { cols } from "@/lib/db";
import { handle } from "@/lib/http";

/** Latest audit-log events (hash-chained). */
export async function GET() {
  await connection();
  return handle(async () => {
    const c = await cols();
    const events = await c.db.collection("audit_log").find({}).sort({ _id: -1 }).limit(25).toArray();
    return { events };
  });
}
