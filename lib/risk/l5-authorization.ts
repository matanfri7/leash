import type { Agent, ChargeBody, Signal, Ticket } from "../types";

/**
 * L5 — authorization check at charge time. Deterministic, no I/O, no LLM.
 * Returns an empty list when the charge may proceed.
 */
export function authorizeCharge(
  charge: ChargeBody,
  ticket: Ticket | null,
  agent: Agent | null,
  now = new Date(),
): Signal[] {
  const out: Signal[] = [];
  const s = (code: string, message: string): Signal => ({
    layer: "L5",
    code,
    severity: "high",
    points: 0,
    message,
  });

  if (!ticket) {
    out.push(s("L5_NO_TICKET", "No approved ticket exists for this charge."));
    return out;
  }
  if (ticket.used) out.push(s("L5_TICKET_USED", "This single-use ticket was already used."));
  if (new Date(ticket.expiresAt).getTime() <= now.getTime()) {
    out.push(s("L5_TICKET_EXPIRED", "The ticket has expired."));
  }
  if (charge.merchantDomain.toLowerCase() !== ticket.merchantDomain.toLowerCase()) {
    out.push(
      s(
        "L5_MERCHANT_MISMATCH",
        `Charge from ${charge.merchantDomain} but the ticket is locked to ${ticket.merchantDomain}.`,
      ),
    );
  }
  if (!(charge.amount > 0) || charge.amount > ticket.amountCap) {
    out.push(s("L5_OVER_CAP", `Charge $${charge.amount} exceeds the ticket cap of $${ticket.amountCap}.`));
  }
  if (!agent) out.push(s("L5_UNKNOWN_AGENT", "The ticket's agent no longer exists."));
  else if (agent.status === "frozen") out.push(s("L5_AGENT_FROZEN", "The agent is frozen."));
  return out;
}
