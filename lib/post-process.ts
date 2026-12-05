/**
 * Work that runs after /api/pay has answered (next/server `after`): it never delays a payment.
 *   1. counterfactual replay (L3) — may escalate the color
 *   2. fleet memory (Cognee): remember red incidents, link requests that memory caught
 *   3. scam pages (Atlas Vector Search): embed + store pages of red requests
 *   4. evidence (Archil): forensic audit trail of the run
 * Steps run in order; one failing step never stops the next.
 */
import { storeEvidence } from "./audit-trail";
import { cols } from "./db";
import { recordProtection, rememberIncident } from "./fleet-memory";
import { storeScamPages } from "./scam-pages";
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

async function fleetMemoryStep(requestId: string) {
  const c = await cols();
  const r = await c.requests.findOne({ _id: requestId });
  if (!r) return;
  await recordProtection(c, r);
  await rememberIncident(c, r, await c.merchants.find({}).toArray());
}

async function scamPagesStep(requestId: string) {
  const c = await cols();
  const r = await c.requests.findOne({ _id: requestId });
  if (r) await storeScamPages(c, r, await c.merchants.find({}).toArray());
}

async function evidenceStep(requestId: string) {
  const c = await cols();
  const r = await c.requests.findOne({ _id: requestId });
  if (r) await storeEvidence(c, r);
}

const STEPS: [string, Step][] = [
  ["counterfactual", counterfactualStep],
  ["fleet-memory", fleetMemoryStep],
  ["scam-pages", scamPagesStep],
  ["evidence", evidenceStep], // last: captures the final color and counterfactual signals
];

export async function postProcessPayment(requestId: string) {
  for (const [name, step] of STEPS) {
    try {
      await step(requestId);
    } catch (e) {
      console.error(`[post-process] ${name} failed for ${requestId}:`, e instanceof Error ? e.message : e);
    }
  }
}
