/**
 * Work that runs after /api/pay has answered (next/server `after`): it never delays a payment.
 *   - counterfactual replay (L3)
 * Each step is isolated: one failing step never stops the others.
 */
import { cols } from "./db";
import { addAlert } from "./payments";
import { counterfactual } from "./risk/counterfactual";
import { clampReputation, RISK_CONFIG } from "./risk/risk-config";

type Step = (requestId: string) => Promise<void>;

async function counterfactualStep(requestId: string) {
  const c = await cols();
  const r = await c.requests.findOne({ _id: requestId });
  if (!r) return;
  const [mandate, registry] = await Promise.all([c.mandates.findOne({ _id: r.mandateId }), c.merchants.find({}).toArray()]);
  const out = await counterfactual(r, mandate, registry);
  await c.requests.updateOne(
    { _id: requestId },
    {
      $set: { counterfactual: { state: out.state, note: out.note }, "risk.score": out.score, "risk.color": out.color },
      ...(out.signals.length ? { $push: { "risk.signals": { $each: out.signals } } } : {}),
    },
  );
  if (out.color !== r.risk.color) {
    await addAlert(c, {
      agentId: r.agentId,
      requestId,
      color: out.color,
      severity: "high",
      message: `Escalated to ${out.color.toUpperCase()} by counterfactual replay: ${out.signals[0]?.message ?? out.note}`,
    });
    if (out.color === "red") {
      const agent = await c.agents.findOne({ _id: r.agentId });
      if (agent) await c.agents.updateOne({ _id: agent._id }, { $set: { reputation: clampReputation(agent.reputation + RISK_CONFIG.reputation.red) } });
    }
  }
}

const STEPS: [string, Step][] = [["counterfactual", counterfactualStep]];

export async function postProcessPayment(requestId: string) {
  await Promise.all(
    STEPS.map(async ([name, step]) => {
      try {
        await step(requestId);
      } catch (e) {
        console.error(`[post-process] ${name} failed for ${requestId}:`, e instanceof Error ? e.message : e);
      }
    }),
  );
}
