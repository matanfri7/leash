import { after, connection } from "next/server";
import { runBefore, runLlm, runScripted } from "@/agents/harness";
import { findScenario, SCENARIOS } from "@/agents/scenarios";
import type { HarnessState } from "@/agents/tools";
import { handle, readJson } from "@/lib/http";
import { HttpError } from "@/lib/payments";

/**
 * Demo control: run one of the agents/scenarios.ts agents against this gateway,
 * the same as `npm run demo:N`, so a scenario can be started from the dashboard.
 * POST { scenario: "scam" | 1–6, live?: boolean }  → starts it in the background.
 * GET → the scenarios and the state of each run.
 */

type Run = { key: string; startedAt: string; state: "running" | "done" | "failed"; mode: "scripted" | "live"; note?: string };
const runs = new Map<string, Run>();

export async function GET() {
  await connection();
  return handle(async () => ({
    scenarios: SCENARIOS.map((s) => ({ key: s.key, title: s.title, agentId: s.agentId, task: s.task, budget: s.budget })),
    runs: [...runs.values()],
  }));
}

export async function POST(req: Request) {
  return handle(async () => {
    const body = (await readJson(req)) as { scenario?: unknown; live?: unknown };
    const s = findScenario(String(body?.scenario ?? ""));
    if (!s) throw new HttpError(400, `unknown scenario; one of ${SCENARIOS.map((x) => x.key).join(", ")}`);
    if (runs.get(s.key)?.state === "running") throw new HttpError(409, `${s.key} is already running`);

    const live = body?.live === true;
    const baseUrl = new URL(req.url).origin;
    const run: Run = { key: s.key, startedAt: new Date().toISOString(), state: "running", mode: live ? "live" : "scripted" };
    runs.set(s.key, run);

    after(async () => {
      const st: HarnessState = { baseUrl, agentId: s.agentId, mandateId: s.mandateId, agentName: s.agentName, visitedPages: [], reasoning: [] };
      try {
        await runBefore(s, baseUrl);
        if (live) await runLlm(s, st);
        else await runScripted(s, st);
        run.state = "done";
        run.note = st.finished;
      } catch (e) {
        run.state = "failed";
        run.note = e instanceof Error ? e.message : String(e);
      }
    });
    return { started: s.key, title: s.title, mode: run.mode };
  });
}
