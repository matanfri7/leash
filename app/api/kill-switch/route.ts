import { handle } from "@/lib/http";
import { killSwitch } from "@/lib/payments";

/** Freeze every agent. Any new request is then declined at L0 (AGENT_FROZEN). */
export async function POST() {
  return handle(() => killSwitch());
}
