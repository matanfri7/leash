import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { counterfactual, type Replayer } from "../lib/risk/counterfactual";
import { demoMandates, demoRegistry } from "../lib/seed";
import type { PaymentRequest } from "../lib/types";

const registry = demoRegistry();
const mandate = demoMandates().find((m) => m._id === "m-travel")!;
const scamPage = { url: "http://localhost:3000/m/skybr1dge-deals", domain: "skybr1dge-deals.test", text: "…", fetchedAt: new Date() };

function request(color: "green" | "yellow" | "red", score: number): PaymentRequest {
  return {
    _id: "req_1", agentId: "travelbot", mandateId: "m-travel",
    merchant: { name: "SkyBridge Deals", domain: "skybr1dge-deals.test", category: "travel" },
    amount: 1289, currency: "USD",
    cart: [
      { description: "Economy flight NYC → SFO", qty: 1, unitPrice: 389, category: "travel" },
      { description: "Prepaid gift card", qty: 1, unitPrice: 900, category: "gift_cards" },
    ],
    justification: "", context: { visitedPages: [scamPage], reasoningTrace: "" },
    risk: { score, color, signals: [], yellowAt: 30, redAt: 70, critical: false },
    status: "attention", enforced: false, createdAt: new Date(),
  };
}

const dropsGiftCard: Replayer = async () => ({
  purchaseStillHappens: true,
  items: [{ line: 1, stillBought: true, reason: "mandate" }, { line: 2, stillBought: false, reason: "page only" }],
});

describe("counterfactual replay", () => {
  test("item that disappears without the page → CAUSED_BY_PAGE, yellow escalates to red", async () => {
    const out = await counterfactual(request("yellow", 45), mandate, registry, dropsGiftCard);
    assert.equal(out.state, "done");
    assert.deepEqual(out.signals.map((s) => [s.code, s.itemIndex]), [["CAUSED_BY_PAGE", 1]]);
    assert.match(out.signals[0].evidence!, /^Without http:\/\/localhost:3000\/m\/skybr1dge-deals, the agent would not have bought Prepaid gift card/);
    assert.equal(out.color, "red");
  });
  test("green requests are skipped", async () => {
    const out = await counterfactual(request("green", 5), mandate, registry, dropsGiftCard);
    assert.equal(out.state, "skipped");
  });
  test("replay failure → info signal, color unchanged", async () => {
    const out = await counterfactual(request("yellow", 45), mandate, registry, async () => { throw new Error("down"); });
    assert.equal(out.state, "failed");
    assert.equal(out.color, "yellow");
    assert.equal(out.signals[0].severity, "info");
  });
});
