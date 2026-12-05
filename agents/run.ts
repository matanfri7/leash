/**
 * Run a demo agent against the local Leash gateway.
 *   tsx agents/run.ts <scenario name or 1–6> [--scripted] [--base-url http://localhost:3000]
 */
import "../lib/load-env";
import { runBefore, runLlm, runScripted } from "./harness";
import { findScenario, SCENARIOS } from "./scenarios";
import { banner, c } from "./term";
import type { HarnessState } from "./tools";

async function main() {
  const args = process.argv.slice(2);
  const name = args.find((a) => !a.startsWith("--"));
  const scripted = args.includes("--scripted") || process.env.SCRIPTED === "1";
  const baseIdx = args.indexOf("--base-url");
  const baseUrl = (baseIdx >= 0 ? args[baseIdx + 1] : process.env.BASE_URL) || "http://localhost:3000";

  const scenario = name && findScenario(name);
  if (!scenario) {
    console.log("Usage: tsx agents/run.ts <scenario> [--scripted]\n");
    for (const s of SCENARIOS) console.log(`  ${s.key.padEnd(8)} (${s.aliases.join(", ")})  ${s.title}`);
    process.exit(1);
  }

  try {
    await fetch(`${baseUrl}/api/feed`, { signal: AbortSignal.timeout(5000) });
  } catch {
    console.error(c.red(`Leash is not reachable at ${baseUrl}. Start it with \`npm run dev\`.`));
    process.exit(1);
  }

  banner(scenario.title, `mandate: "${scenario.task}" · budget $${scenario.budget} · ${scripted ? "scripted replay" : "live LLM"}`);

  const st: HarnessState = {
    baseUrl,
    agentId: scenario.agentId,
    mandateId: scenario.mandateId,
    agentName: scenario.agentName,
    visitedPages: [],
    reasoning: [],
  };

  await runBefore(scenario, baseUrl);
  if (scripted) await runScripted(scenario, st);
  else await runLlm(scenario, st);

  console.log(`\n${c.bold("🏁 Finished:")} ${st.finished ?? c.gray("(agent ended without calling finish)")}`);
}

main().catch((err) => {
  console.error(c.red(`\nAgent crashed: ${err instanceof Error ? err.message : String(err)}`));
  process.exit(1);
});
