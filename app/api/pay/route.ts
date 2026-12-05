import { handle, readJson } from "@/lib/http";
import { parsePayBody, processPayment } from "@/lib/payments";

/** Agent payment request → risk engine (L0–L4) → approve / review / decline. */
export async function POST(req: Request) {
  return handle(async () => processPayment(parsePayBody(await readJson(req))));
}
