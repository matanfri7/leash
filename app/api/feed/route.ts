import { connection } from "next/server";
import { handle } from "@/lib/http";
import { getFeed } from "@/lib/payments";

/**
 * Latest requests/agents for the dashboard.
 * When Mongo is unreachable (Vercel demo, local without db:local), return an empty
 * demo feed so the champion UI stays on the client fleet without ECONNREFUSED banners.
 */
export async function GET() {
  await connection();
  return handle(async () => {
    try {
      const feed = await getFeed();
      return { ...feed, mode: "engine" as const };
    } catch (err) {
      console.warn("[feed] Mongo unavailable; serving demo mode", err instanceof Error ? err.message : err);
      return {
        mode: "demo" as const,
        requests: [],
        agents: [],
        alerts: [],
        stats: { spendToday: 0, held: 0, blocked: 0 },
        serverTime: new Date().toISOString(),
      };
    }
  });
}
