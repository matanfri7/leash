import { connection } from "next/server";
import { handle } from "@/lib/http";
import { getFeed } from "@/lib/payments";

/** Latest requests, agents, alerts and today's totals for the dashboard (polled every 1s). */
export async function GET() {
  await connection();
  return handle(() => getFeed());
}
