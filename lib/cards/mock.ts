import { newId } from "../db";
import type { CardProvider, IssuedCard } from "./provider";

export class MockCardProvider implements CardProvider {
  name = "mock";
  async issue(): Promise<IssuedCard> {
    return {
      ticketId: newId("tkt"),
      last4: String(Math.floor(1000 + Math.random() * 9000)),
    };
  }
}
