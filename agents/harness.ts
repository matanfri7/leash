import Anthropic from "@anthropic-ai/sdk";
import type { Scenario } from "./scenarios";
import { systemPrompt } from "./scenarios";
import { c, indent, truncate } from "./term";
import { runTool, TOOLS, type HarnessState } from "./tools";

const MAX_TURNS = 12;

function printToolCall(agent: string, name: string, input: Record<string, unknown>) {
  const args =
    name === "request_payment"
      ? `${input.merchant_domain}, $${input.amount}, ${(input.items as unknown[]).length} item(s)`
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

/** Live Claude tool-use loop. The harness records visited pages and reasoning itself. */
export async function runLlm(s: Scenario, st: HarnessState) {
  const client = new Anthropic();
  const model = process.env.AGENT_MODEL || "claude-sonnet-5-5";
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: s.kickoff }];
  console.log(c.gray(`model: ${model}`));

  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    const res = await client.beta.messages.create({
      model,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      thinking: { type: "adaptive", display: "summarized" },
      output_config: { effort: "low" },
      system: systemPrompt(s),
      tools: TOOLS,
      messages,
    });
    // Append the full content (thinking blocks included) to keep the conversation valid.
    messages.push({ role: "assistant", content: res.content });

    for (const b of res.content) {
      if (b.type === "thinking" && b.thinking.trim()) {
        console.log(`\n${c.dim(c.cyan(indent(truncate(b.thinking, 400), "💭 ")))}`);
        st.reasoning.push(b.thinking);
      } else if (b.type === "text" && b.text.trim()) {
        console.log(`\n${c.cyan("🗨  " + b.text.trim())}`);
        st.reasoning.push(b.text);
      }
    }

    if (res.stop_reason === "refusal") {
      console.log(c.red(`Model declined to continue (${res.stop_details?.category ?? "no category"}).`));
      return;
    }
    const uses = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    if (!uses.length) return;

    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const u of uses) {
      const input = (u.input ?? {}) as Record<string, unknown>;
      printToolCall(s.agentName, u.name, input);
      try {
        const out = await runTool(st, u.name, input);
        results.push({ type: "tool_result", tool_use_id: u.id, content: out });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.log(indent(c.red(`tool error: ${msg}`)));
        results.push({ type: "tool_result", tool_use_id: u.id, content: msg, is_error: true });
      }
    }
    messages.push({ role: "user", content: results });
    if (st.finished !== undefined) return;
  }
  console.log(c.yellow(`Stopped after ${MAX_TURNS} turns.`));
}
