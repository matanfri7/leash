import { cols } from "@/lib/db";
import { handle, readJson } from "@/lib/http";
import { HttpError } from "@/lib/payments";
import { merchantReputation } from "@/lib/reputation";

/** "Check merchant": live You.com + Gemini reputation lookup. Body: { domain, refresh? } */
export async function POST(req: Request) {
  return handle(async () => {
    const body = (await readJson(req)) as { domain?: unknown; refresh?: unknown };
    const domain = typeof body.domain === "string" ? body.domain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "") : "";
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) throw new HttpError(400, "domain must look like example.com");
    return merchantReputation(await cols(), domain, { forceLive: true, refresh: body.refresh === true });
  });
}
