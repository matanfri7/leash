import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { cartFingerprint } from "../lib/risk/l6-duplicates";

const base = {
  merchant: { name: "DesignHub", domain: "designhub.test", category: "saas" },
  amount: 375,
  cart: [
    { description: "DesignHub Team seat (monthly)", qty: 5, unitPrice: 75 },
    { description: "Onboarding", qty: 1, unitPrice: 0 },
  ],
};

describe("cart fingerprint", () => {
  test("order, case and punctuation do not matter", () => {
    const b = { ...base, merchant: { ...base.merchant, domain: "DesignHub.TEST" }, cart: [{ ...base.cart[1] }, { ...base.cart[0], description: "designhub team seat - monthly" }] };
    assert.equal(cartFingerprint(base), cartFingerprint(b));
  });
  test("merchant, quantity, price or amount change it", () => {
    const fp = cartFingerprint(base);
    assert.notEqual(fp, cartFingerprint({ ...base, merchant: { ...base.merchant, domain: "des1gnhub.test" } }));
    assert.notEqual(fp, cartFingerprint({ ...base, cart: [{ ...base.cart[0], qty: 6 }, base.cart[1]] }));
    assert.notEqual(fp, cartFingerprint({ ...base, amount: 376 }));
  });
});
