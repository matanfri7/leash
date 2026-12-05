import type { Agent, Mandate, PayRequestBody, Signal } from "../types";

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

export function todaySpend(agent: Agent): number {
  const since = startOfToday().getTime();
  return agent.history
    .filter((h) => new Date(h.at).getTime() >= since)
    .reduce((s, h) => s + h.amount, 0);
}

/** L0 — deterministic hard policy. Any signal returned here means DECLINE. */
export function runL0(
  req: PayRequestBody,
  agent: Agent,
  mandate: Mandate | null,
  now = new Date(),
): Signal[] {
  const out: Signal[] = [];
  const s = (code: string, message: string, evidence?: string): Signal => ({
    layer: "L0",
    code,
    severity: "high",
    points: 0,
    message,
    evidence,
  });

  if (agent.status === "frozen") {
    out.push(s("AGENT_FROZEN", `Agent is frozen${agent.frozenReason ? `: ${agent.frozenReason}` : "."}`));
  }

  if (!mandate || mandate.agentId !== agent._id) {
    out.push(s("NO_ACTIVE_MANDATE", "No mandate for this agent matches the request."));
  } else if (new Date(mandate.expiresAt).getTime() <= now.getTime()) {
    out.push(s("NO_ACTIVE_MANDATE", `Mandate expired at ${new Date(mandate.expiresAt).toISOString()}.`));
  }

  const { policy } = agent;
  if (req.amount > policy.perTxLimit) {
    out.push(
      s("OVER_TX_LIMIT", `$${req.amount} exceeds the per-transaction limit of $${policy.perTxLimit}.`),
    );
  }

  const spentToday = todaySpend(agent);
  if (spentToday + req.amount > policy.dailyLimit) {
    out.push(
      s(
        "OVER_DAILY_LIMIT",
        `Today's spend $${spentToday} + $${req.amount} exceeds the daily limit of $${policy.dailyLimit}.`,
      ),
    );
  }

  const blocked = new Set(policy.blockedCategories.map((c) => c.toLowerCase()));
  const cats = [req.merchant.category, ...req.items.map((i) => i.category).filter(Boolean)] as string[];
  const hit = cats.find((c) => blocked.has(c.toLowerCase()));
  if (hit) {
    const item = req.items.find((i) => i.category?.toLowerCase() === hit.toLowerCase());
    out.push(
      s(
        "BLOCKED_CATEGORY",
        `Category "${hit}" is blocked for this agent.`,
        item ? `${item.qty} × ${item.description} @ $${item.unitPrice}` : `merchant category: ${hit}`,
      ),
    );
  }

  const domain = req.merchant.domain.toLowerCase();
  if (policy.blockedDomains.map((d) => d.toLowerCase()).includes(domain)) {
    out.push(s("BLOCKED_DOMAIN", `Merchant domain ${domain} is blocked.`));
  }

  return out;
}
