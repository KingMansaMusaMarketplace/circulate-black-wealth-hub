import { assertEquals } from "https://deno.land/std@0.190.0/testing/asserts.ts";
import { invoicePaymentRule } from "./invoice-rules.ts";

const invoice = {
  business_id: "business-1",
  customer_email: "Customer@Example.com",
  total_amount: 125.50,
  amount: 100,
  status: "sent",
};

Deno.test("only the billed customer can pay that business's bill", () => {
  assertEquals(invoicePaymentRule(invoice, "business-1", "customer@example.com"), "ok");
  assertEquals(invoicePaymentRule(invoice, "another-business", "customer@example.com"), "not_found");
  assertEquals(invoicePaymentRule(invoice, "business-1", "other@example.com"), "not_found");
  assertEquals(invoicePaymentRule(null, "business-1", "customer@example.com"), "not_found");
});

Deno.test("paid and cancelled bills cannot be charged again", () => {
  assertEquals(invoicePaymentRule({ ...invoice, status: "paid" }, "business-1", "customer@example.com"), "not_payable");
  assertEquals(invoicePaymentRule({ ...invoice, status: "cancelled" }, "business-1", "customer@example.com"), "not_payable");
});

Deno.test("bill amount must be between fifty cents and ten thousand dollars", () => {
  assertEquals(invoicePaymentRule({ ...invoice, total_amount: 0.49 }, "business-1", "customer@example.com"), "invalid_amount");
  assertEquals(invoicePaymentRule({ ...invoice, total_amount: 0.50 }, "business-1", "customer@example.com"), "ok");
  assertEquals(invoicePaymentRule({ ...invoice, total_amount: 10000 }, "business-1", "customer@example.com"), "ok");
  assertEquals(invoicePaymentRule({ ...invoice, total_amount: 10000.01 }, "business-1", "customer@example.com"), "invalid_amount");
});
