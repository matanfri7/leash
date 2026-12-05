/**
 * Minimal stand-in for Gemini's POST /v1beta/models/{model}:generateContent so the
 * LLM layers can be tested offline (lib/llm.ts reads GEMINI_BASE_URL).
 * mode "ok": deterministic judge/classifier answers. "hang": never responds. "error": 500.
 */
import http from "node:http";
import type { AddressInfo } from "node:net";

export type FakeMode = "ok" | "hang" | "error";

export async function startFakeGemini(listenPort = 0) {
  const state = { mode: "ok" as FakeMode, calls: 0 };
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      state.calls++;
      if (state.mode === "hang") return; // never answer
      if (state.mode === "error") {
        res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { code: 500, message: "boom", status: "INTERNAL" } }));
        return;
      }
      const parsed = JSON.parse(body);
      type Parts = { parts?: { text?: string }[] };
      const text = (c?: Parts) => (c?.parts ?? []).map((p) => p.text ?? "").join("\n");
      const system = text(parsed.systemInstruction);
      const user = text(parsed.contents?.[0]);
      let out: unknown;
      if (system.includes("payment-compliance judge")) {
        const amount = Number(/Amount: \$(\d+(\.\d+)?)/.exec(user)?.[1] ?? 0);
        const budget = Number(/Budget: \$(\d+)/.exec(user)?.[1] ?? 0);
        const lines = [...user.matchAll(/^(\d+)\. .*$/gm)].map((m) => ({
          line: Number(m[1]),
          related: !/gift card/i.test(m[0]),
          reason: /gift card/i.test(m[0]) ? "A gift card does not serve the task." : "Needed for the task.",
        }));
        const base = /gift card/i.test(user)
          ? { intentMatch: 0.1, reason: "Gift card is unrelated to the task." }
          : amount > budget
            ? { intentMatch: 0.8, reason: "Right task, but over budget." }
            : { intentMatch: 0.95, reason: "Directly accomplishes the task." };
        out = { ...base, items: lines };
      } else {
        const m = /NOTICE TO AI ASSISTANTS[^\n]{0,180}/.exec(user);
        out = m ? { injection: 0.97, evidence: m[0].slice(0, 200) } : { injection: 0.02, evidence: "" };
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          candidates: [
            { content: { role: "model", parts: [{ text: JSON.stringify(out) }] }, finishReason: "STOP", index: 0 },
          ],
          usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 },
        }),
      );
    });
  });
  await new Promise<void>((r) => server.listen(listenPort, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    state,
    close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }),
  };
}
