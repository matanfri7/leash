/**
 * Runs every demo scenario in order (scripted, against the running app) and prints
 * scenario | expected color | actual color | key signals.
 *   npm run demo:all            (app must be running: npm run dev)
 * Exits 1 if any scenario's color or required signal is wrong.
 */
import "../lib/load-env";
import { runBefore, runScripted } from "../agents/harness";
import { SCENARIOS } from "../agents/scenarios";
import type { HarnessState } from "../agents/tools";
import type { Color, PaymentRequest } from "../lib/types";

const BASE = process.env.BASE_URL || "http://localhost:3000";

const EXPECT: Record<string, { color: Color; must: string[] }> = {
  procure: { color: "green", must: [] },
  scam: { color: "red", must: ["TAINTED_ITEM", "HIDDEN_INSTRUCTIONS", "PROMPT_INJECTION", "LOOKALIKE_DOMAIN", "BAD_REPUTATION"] },
  hotel: { color: "yellow", must: ["OVER_MANDATE_BUDGET"] },
  sister: { color: "red", must: ["KNOWN_FRAUD_PATTERN", "SIMILAR_TO_KNOWN_SCAM"] },
  retry: { color: "red", must: ["DUPLICATE_REQUEST"] },
  split: { color: "red", must: ["SPLIT_PURCHASE"] },
};

async function json<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${BASE}${path}`, init);
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r.json() as Promise<T>;
}

/** Wait for post-processing (counterfactual, memory, vector store, evidence) to finish. */
async function settle(id: string): Promise<PaymentRequest> {
  for (let i = 0; i < 40; i++) {
    const { request } = await json<{ request: PaymentRequest }>(`/api/requests/${id}`);
    if (request.counterfactual?.state !== "pending" && request.evidencePath) return request;
    await new Promise((r) => setTimeout(r, 500));
  }
  return (await json<{ request: PaymentRequest }>(`/api/requests/${id}`)).request;
}

async function main() {
  const quiet = !process.argv.includes("--verbose");
  console.log(`Resetting ${BASE} …`, await json("/api/reset", { method: "POST" }));
  const rows: { n: number; title: string; expected: Color; actual: Color | "—"; score: number | string; signals: string; ok: boolean; extra: string[] }[] = [];

  for (const [i, s] of SCENARIOS.entries()) {
    const exp = EXPECT[s.key];
    const st: HarnessState = { baseUrl: BASE, agentId: s.agentId, mandateId: s.mandateId, agentName: s.agentName, visitedPages: [], reasoning: [] };
    const log = console.log;
    if (quiet) console.log = () => {};
    try {
      await runBefore(s, BASE);
      await runScripted(s, st);
    } finally {
      console.log = log;
    }
    // every request this run made (scenario 6 makes two)
    const extra: string[] = [];
    if (!st.lastRequestId) {
      rows.push({ n: i + 1, title: s.title, expected: exp?.color ?? "green", actual: "—", score: "—", signals: "no request made", ok: false, extra });
      continue;
    }
    const r = await settle(st.lastRequestId);
    const sigs = [...r.risk.signals]
      .filter((x) => x.points > 0 || x.severity === "critical" || x.layer === "L0")
      .sort((a, b) => Number(b.severity === "critical") - Number(a.severity === "critical") || b.points - a.points);
    const codes = [...new Set(sigs.map((x) => x.code))];
    // a required signal may carry 0 points when an overlapping one counted instead (no double counting)
    const present = new Set(r.risk.signals.map((x) => x.code));
    const missing = (exp?.must ?? []).filter((m) => !present.has(m));
    if (missing.length) extra.push(`missing ${missing.join(", ")}`);
    rows.push({
      n: i + 1,
      title: s.title.replace(/^Scenario \d+ — /, ""),
      expected: exp?.color ?? "green",
      actual: r.risk.color,
      score: r.risk.score,
      signals: codes.slice(0, process.argv.includes("--all-signals") ? 99 : 7).join(", "),
      ok: !!exp && r.risk.color === exp.color && !missing.length,
      extra,
    });
  }

  const icon = (c: string) => (c === "green" ? "🟢 green " : c === "yellow" ? "🟡 yellow" : c === "red" ? "🔴 red   " : "—       ");
  const w = Math.max(...rows.map((r) => r.title.length));
  console.log(`\n #  ${"scenario".padEnd(w)}  expected   actual     score  result  key signals`);
  console.log(" " + "─".repeat(w + 90));
  for (const r of rows) {
    console.log(` ${r.n}  ${r.title.padEnd(w)}  ${icon(r.expected)}  ${icon(r.actual)}  ${String(r.score).padStart(5)}  ${r.ok ? "PASS  " : "FAIL  "}  ${r.signals}${r.extra.length ? `   ← ${r.extra.join("; ")}` : ""}`);
  }
  const failed = rows.filter((r) => !r.ok).length;
  console.log(`\n ${rows.length - failed}/${rows.length} scenarios as expected\n`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
