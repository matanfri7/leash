import { handle, readJson } from "@/lib/http";
import { chargeTicket } from "@/lib/payments";

/** Merchant checkout → L5 deterministic authorization check. */
export async function POST(req: Request) {
  return handle(async () => chargeTicket(await readJson(req)));
}
