import { DEFAULT_MODEL, runToolLoop } from "../lib/llm";
import type { Scenario } from "./scenarios";
import { systemPrompt } from "./scenarios";
import { c, indent, truncate } from "./term";
import { runTool, TOOLS, type HarnessState } from "./tools";

const MAX_TURNS = 12;

function printToolCall(agent: string, name: string, input: Record<string, unknown>) {
  const args =
    name === "request_payment"
      ? `${input.merchant_domain}, $${input.amount}, ${((input.cart ?? input.items ?? []) as unknown[]).length} cart line(s)`
      : Object.values(input)
          .map((v) => (typeof v === "string" ? v : JSON.stringify(v)))
          .join(", ");
  console.log(`\n${c.bold(c.blue(`🤖 ${agent}`))} ${c.gray("▸")} ${c.bold(name)}${c.gray(`(${truncate(args, 120)})`)}`);
}

function substitute(input: Record<string, unknown>, st: HarnessState): Record<string, unknown> | null {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (v === "$TICKET" || v === "$TICKET_DOMAIN" || v === "$TICKET_AMOUNT") {
      if (!st.lastTicket) return null;
      out[k] =
        v === "$TICKET"
          ? st.lastTicket.ticketId
          : v === "$TICKET_DOMAIN"
            ? st.lastTicket.merchantDomain
            : st.lastTicket.amount;
    } else out[k] = v;
  }
  return out;
}

/** Replays a fixed tool sequence without the LLM (stage-safe fallback). */
export async function runScripted(s: Scenario, st: HarnessState) {
  for (const step of s.scripted(st.baseUrl)) {
    const input = substitute(step.input, st);
    if (!input) continue; // e.g. checkout with no approved ticket
    if (step.think) {
      console.log(`\n${c.cyan("💭 " + step.think)}`);
      st.reasoning.push(step.think);
    }
    printToolCall(s.agentName, step.tool, input);
    await runTool(st, step.tool, input);
    if (step.tool === "finish") break;
  }
}

/** Live LLM function-calling loop (via lib/llm). The harness records visited pages and reasoning itself. */
export async function runLlm(s: Scenario, st: HarnessState) {
  console.log(c.gray(`model: ${process.env.AGENT_MODEL || DEFAULT_MODEL}`));
  const result = await runToolLoop([{ role: "user", text: s.kickoff }], TOOLS, {
    system: systemPrompt(s),
    maxTurns: MAX_TURNS,
    runTool: (name, input) => runTool(st, name, input),
    onThought: (t) => {
      console.log(`\n${c.dim(c.cyan(indent(truncate(t, 400), "💭 ")))}`);
      st.reasoning.push(t);
    },
    onText: (t) => {
      console.log(`\n${c.cyan("🗨  " + t.trim())}`);
      st.reasoning.push(t);
    },
    onToolCall: (name, input) => printToolCall(s.agentName, name, input),
    onToolError: (_name, msg) => console.log(indent(c.red(`tool error: ${msg}`))),
    shouldStop: () => st.finished !== undefined,
  });
  if (result.stop === "blocked") console.log(c.red(`Model declined to continue (${result.reason}).`));
  if (result.stop === "max_turns") console.log(c.yellow(`Stopped after ${MAX_TURNS} turns.`));
}
