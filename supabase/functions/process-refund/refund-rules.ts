export type RefundAmountRule =
  | { kind: "full" }
  | { kind: "partial"; cents: number }
  | { kind: "invalid" };

/** Only an omitted amount means a full refund; every supplied value must be valid. */
export function refundAmountRule(value: unknown): RefundAmountRule {
  if (typeof value === "undefined") return { kind: "full" };
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return { kind: "invalid" };
  const cents = Math.round(value * 100);
  if (!Number.isSafeInteger(cents) || cents < 1 || Math.abs(cents / 100 - value) > 0.000001) return { kind: "invalid" };
  return { kind: "partial", cents };
}
