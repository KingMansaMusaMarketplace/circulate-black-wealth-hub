import { assertEquals } from "https://deno.land/std@0.190.0/testing/asserts.ts";
import { statusOwnership } from "./workflow-rules.ts";

Deno.test("workflow status changes require a business ownership rule", () => {
  assertEquals(statusOwnership("customers"), "business");
  assertEquals(statusOwnership("bookings"), "business");
  assertEquals(statusOwnership("business_needs"), "business");
  assertEquals(statusOwnership("b2b_connections"), "connection");
});

Deno.test("support tickets and caller-selected tables are refused", () => {
  assertEquals(statusOwnership("support_tickets"), null);
  assertEquals(statusOwnership("businesses"), null);
  assertEquals(statusOwnership(undefined), null);
});
