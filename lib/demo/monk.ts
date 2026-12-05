/** Monk white-glove display layer. Does not change backend agent IDs. */

export const MONK = {
  company: "Monk",
  productLine: "Agent Guardrails",
  consoleName: "Monk Control",
  tagline: "Realtime supervision for AR agents that touch money",
  buyer: "Jeffrey Chi · Francesco Coacci · Oat Wongsajjathiti",
  buyerShort: "Monk founding eng",
  pitch:
    "The production control plane Monk’s harness deserves — exception queue, playbook limits, fleet fraud memory, kill switch.",
  accent: "#3DDC97", // cash / go — sharp on charcoal
  accentMuted: "#1FA971",
  warn: "#F5A524",
  danger: "#F04343",
  surface: "#0B0D10",
  panel: "#12151A",
  border: "#1E242C",
} as const;

/** Display enrichment keyed by backend agent _id — never invent payment agents. */
export const AGENT_DISPLAY: Record<
  string,
  { role: string; lane: string; blurb: string }
> = {
  procurebot: {
    role: "Vendor disbursement",
    lane: "Payables · SaaS seats",
    blurb: "Settles approved vendor carts under playbook budget — same guardrail pattern as cash-app auto-match.",
  },
  travelbot: {
    role: "Disbursement · travel",
    lane: "Payables · travel",
    blurb: "Books travel within playbook caps. Prompt injection on a lookalike merchant is a freeze event.",
  },
  "travelbot-2": {
    role: "Disbursement · lodging",
    lane: "Payables · offsite",
    blurb: "Hotel / lodging carts. Over-budget holds escalate to the exception queue like cash-app review.",
  },
};

/** Collections channel agents — UI supervision only; no payment API IDs. */
export const CHANNEL_AGENTS = [
  {
    id: "julia-email",
    name: "Julia",
    channel: "Email collections",
    status: "supervised" as const,
    blurb: "Playbook-driven email collections. Escalates when judgment is needed — no card access.",
    connectors: ["monk-erp", "cognee-fleet-memory"],
  },
  {
    id: "ryan-voice",
    name: "Ryan",
    channel: "Voice collections",
    status: "supervised" as const,
    blurb: "Outbound / inbound AR voice. Same playbooks as Julia; verified callers only.",
    connectors: ["monk-erp", "cognee-fleet-memory"],
  },
] as const;

export function agentRole(id: string) {
  return AGENT_DISPLAY[id]?.role ?? "Supervised agent";
}

export function agentLane(id: string) {
  return AGENT_DISPLAY[id]?.lane ?? "Fleet";
}
