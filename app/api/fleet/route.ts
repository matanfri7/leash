import { connection } from "next/server";
import { fleetView } from "@/lib/analytics";
import { cols } from "@/lib/db";
import { handle } from "@/lib/http";

/** Fleet view: spend per agent / department / merchant this month, quarantined merchants, drift. */
export async function GET() {
  await connection();
  return handle(async () => fleetView(await cols()));
}
