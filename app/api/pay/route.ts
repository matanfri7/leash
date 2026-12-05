import { after } from "next/server";
import { handle, readJson } from "@/lib/http";
import { parsePayBody, processPayment } from "@/lib/payments";
import { postProcessPayment } from "@/lib/post-process";

/** Agent payment request (Intent Mandate id + Cart) → risk engine → green / yellow / red. */
export async function POST(req: Request) {
  return handle(async () => {
    const result = await processPayment(parsePayBody(await readJson(req)));
    // Counterfactual replay etc. run after the response: they never delay a payment.
    after(() => postProcessPayment(result.requestId));
    return result;
  });
}
