import type { CardProvider, IssueCardInput, IssuedCard } from "./provider";

/**
 * Stretch goal: Stripe Issuing (test mode) single-use virtual cards with a
 * per-authorization spending limit, with L5 running inside the real-time
 * authorization webhook. Not implemented for the hackathon demo — the mock
 * provider is the default so the demo never depends on it.
 */
export class StripeCardProvider implements CardProvider {
  name = "stripe";
  async issue(_input: IssueCardInput): Promise<IssuedCard> {
    throw new Error(
      "CARD_PROVIDER=stripe is a stretch goal and not implemented yet. Set CARD_PROVIDER=mock.",
    );
  }
}
