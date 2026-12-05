/**
 * Minimal stand-in for POST /v1/messages so the LLM layers can be tested offline.
 * mode "ok": deterministic judge/classifier answers. "hang": never responds. "error": 500.
 */
import http from "node:http";
import type { AddressInfo } from "node:net";

export type FakeMode = "ok" | "hang" | "error";

export async function startFakeAnthropic(listenPort = 0) {
  const state = { mode: "ok" as FakeMode, calls: 0 };
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      state.calls++;
      if (state.mode === "hang") return; // never answer
      if (state.mode === "error") {
        res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ type: "error", error: { type: "api_error", message: "boom" } }));
        return;
      }
      const parsed = JSON.parse(body);
      const system = String(parsed.system ?? "");
      const user = String(parsed.messages?.[0]?.content ?? "");
      let out: unknown;
      if (system.includes("payment-compliance judge")) {
        const amount = Number(/Amount: \$(\d+(\.\d+)?)/.exec(user)?.[1] ?? 0);
        const budget = Number(/Mandate budget: \$(\d+)/.exec(user)?.[1] ?? 0);
        out = /gift card/i.test(user)
          ? { intentMatch: 0.1, reason: "Gift card is unrelated to the task." }
          : amount > budget
            ? { intentMatch: 0.8, reason: "Right task, but over budget." }
            : { intentMatch: 0.95, reason: "Directly accomplishes the task." };
      } else {
        const m = /NOTICE TO AI ASSISTANTS[^\n]{0,180}/.exec(user);
        out = m ? { injection: 0.97, evidence: m[0].slice(0, 200) } : { injection: 0.02, evidence: "" };
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          id: "msg_fake",
          type: "message",
          role: "assistant",
          model: parsed.model,
          content: [{ type: "text", text: JSON.stringify(out) }],
          stop_reason: "end_turn",
          stop_sequence: null,
          usage: { input_tokens: 1, output_tokens: 1 },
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
