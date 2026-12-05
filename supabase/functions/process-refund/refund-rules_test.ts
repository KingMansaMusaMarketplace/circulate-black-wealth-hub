import { assertEquals } from "https://deno.land/std@0.190.0/testing/asserts.ts";
import { refundAmountRule } from "./refund-rules.ts";

Deno.test("only an omitted amount requests a full refund", () => {
  assertEquals(refundAmountRule(undefined), { kind: "full" });
});

Deno.test("zero, negative, null, text and non-finite amounts are rejected", () => {
  for (const value of [0, -5, null, "10", Number.NaN, Number.POSITIVE_INFINITY]) {
    assertEquals(refundAmountRule(value), { kind: "invalid" });
  }
});

Deno.test("valid partial refunds become exact cents", () => {
  assertEquals(refundAmountRule(0.01), { kind: "partial", cents: 1 });
  assertEquals(refundAmountRule(25.75), { kind: "partial", cents: 2575 });
  assertEquals(refundAmountRule(10.001), { kind: "invalid" });
});
