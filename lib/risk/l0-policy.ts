import type { Agent, IntentMandate, PayRequestBody, Signal } from "../types";
import { RISK_CONFIG, type RiskConfig } from "./risk-config";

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

/** L0 — deterministic hard policy. Any signal returned here makes the request RED. */
export function runL0(
  req: PayRequestBody,
  agent: Agent,
  mandate: IntentMandate | null,
  now = new Date(),
  cfg: RiskConfig = RISK_CONFIG as RiskConfig,
): Signal[] {
  const out: Signal[] = [];
  const s = (code: string, message: string, evidence?: string, itemIndex?: number): Signal => ({
    layer: "L0",
    code,
    severity: "high",
    points: 0,
    message,
    evidence,
    itemIndex,
  });

  if (agent.status === "frozen") {
    out.push(s("AGENT_FROZEN", `Agent is frozen${agent.frozenReason ? `: ${agent.frozenReason}` : "."}`));
  }

  if (!mandate || mandate.agentId !== agent._id) {
    out.push(s("NO_ACTIVE_MANDATE", "No Intent Mandate for this agent matches the request."));
  } else if (new Date(mandate.expiresAt).getTime() <= now.getTime()) {
    out.push(s("NO_ACTIVE_MANDATE", `Intent Mandate expired at ${new Date(mandate.expiresAt).toISOString()}.`));
  }

  // Agent policy, tightened by company-wide policy (governance, F28).
  const company = cfg.policy;
  const perTx = company.companyPerTxLimit > 0 ? Math.min(agent.policy.perTxLimit, company.companyPerTxLimit) : agent.policy.perTxLimit;
  const daily = company.companyDailyLimit > 0 ? Math.min(agent.policy.dailyLimit, company.companyDailyLimit) : agent.policy.dailyLimit;
  const policy = {
    ...agent.policy,
    perTxLimit: perTx,
    dailyLimit: daily,
    blockedCategories: [...agent.policy.blockedCategories, ...company.blockedCategories],
    blockedDomains: [...agent.policy.blockedDomains, ...company.blockedDomains],
  };
  if (req.amount > policy.perTxLimit) {
    out.push(
      s(
        "OVER_TX_LIMIT",
        `$${req.amount} exceeds the per-transaction limit of $${policy.perTxLimit}${perTx < agent.policy.perTxLimit ? " (company policy)" : ""}.`,
      ),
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
  if (blocked.has(req.merchant.category.toLowerCase())) {
    out.push(s("BLOCKED_CATEGORY", `Merchant category "${req.merchant.category}" is blocked for this agent.`));
  }
  req.cart.forEach((item, i) => {
    if (item.category && blocked.has(item.category.toLowerCase())) {
      out.push(
        s(
          "BLOCKED_CATEGORY",
          `Cart item ${i + 1} is in the blocked category "${item.category}".`,
          `${item.qty} × ${item.description} @ $${item.unitPrice}`,
          i,
        ),
      );
    }
  });

  const domain = req.merchant.domain.toLowerCase();
  if (policy.blockedDomains.map((d) => d.toLowerCase()).includes(domain)) {
    out.push(s("BLOCKED_DOMAIN", `Merchant domain ${domain} is blocked.`));
  }

  return out;
}
