import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { canonical, eventHash, GENESIS } from "../lib/governance/audit-log";

describe("audit log hash chain", () => {
  const at = new Date("2026-12-05T12:00:00Z");
  const e1 = { _id: 1, type: "payment.evaluated", actor: "travelbot", at, data: { amount: 1289, color: "red" } };
  test("canonical JSON ignores key order", () => {
    assert.equal(canonical({ b: 1, a: [2, { d: 3, c: at }] }), canonical({ a: [2, { c: at, d: 3 }], b: 1 }));
  });
  test("hash depends on the event and on the previous hash", () => {
    const h1 = eventHash(GENESIS, e1);
    assert.match(h1, /^[0-9a-f]{64}$/);
    assert.equal(h1, eventHash(GENESIS, { ...e1, data: { color: "red", amount: 1289 } }));
    assert.notEqual(h1, eventHash(GENESIS, { ...e1, data: { amount: 1, color: "red" } }));
    assert.notEqual(h1, eventHash("f".repeat(64), e1));
    assert.notEqual(h1, eventHash(GENESIS, { ...e1, _id: 2 }));
  });
});
