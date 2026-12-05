import { MockCardProvider } from "./mock";
import { StripeCardProvider } from "./stripe";

export interface IssueCardInput {
  requestId: string;
  agentId: string;
  merchantDomain: string;
  amountCap: number;
  expiresAt: Date;
}

export interface IssuedCard {
  ticketId: string;
  last4: string;
}

/** Issues a single-use, merchant-locked, amount-capped card. Agents only ever see ticketId. */
export interface CardProvider {
  name: string;
  issue(input: IssueCardInput): Promise<IssuedCard>;
}

let provider: CardProvider | null = null;

export function cardProvider(): CardProvider {
  if (!provider) {
    provider = process.env.CARD_PROVIDER === "stripe" ? new StripeCardProvider() : new MockCardProvider();
  }
  return provider;
}
