import { handle, readJson } from "@/lib/http";
import { parsePayBody, processPayment } from "@/lib/payments";

/** Agent payment request (Intent Mandate id + Cart) → risk engine → green / yellow / red. */
export async function POST(req: Request) {
  return handle(async () => processPayment(parsePayBody(await readJson(req))));
}
