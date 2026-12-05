import { newId } from "../db";
import type { CardProvider, IssueCardInput, IssuedCard } from "./provider";

export class MockCardProvider implements CardProvider {
  name = "mock";
  async issue(_input: IssueCardInput): Promise<IssuedCard> {
    return {
      ticketId: newId("tkt"),
      last4: String(Math.floor(1000 + Math.random() * 9000)),
    };
  }
}
