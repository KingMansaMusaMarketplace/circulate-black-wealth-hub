import { assertEquals } from "https://deno.land/std@0.190.0/testing/asserts.ts";
import { appleBindingError, appleDate, APPLE_BUNDLE_ID } from "./apple-notification.ts";

const account = "123e4567-e89b-42d3-a456-426614174000";
const transaction = {
  originalTransactionId: "original-1",
  transactionId: "transaction-1",
  appAccountToken: account,
  bundleId: APPLE_BUNDLE_ID,
  productId: "com.mansamusa.essentials.monthly",
  environment: "Production",
  purchaseDate: 1700000000000,
  expiresDate: 1700003600000,
};
const notification = {
  notificationType: "SUBSCRIBED",
  data: { bundleId: APPLE_BUNDLE_ID, environment: "Production" },
};

Deno.test("a production subscription must match the app, product and production environment", () => {
  assertEquals(appleBindingError(notification, transaction, "Production"), null);
  assertEquals(appleBindingError(notification, transaction, "Sandbox"), "Wrong Apple environment");
  assertEquals(appleBindingError({ ...notification, data: { ...notification.data, environment: "Sandbox" } }, transaction, "Production"), "Wrong Apple environment");
});

Deno.test("wrong-app and unknown-product notifications are rejected", () => {
  assertEquals(appleBindingError(notification, { ...transaction, bundleId: "com.other.app" }, "Production"), "Wrong Apple app");
  assertEquals(appleBindingError(notification, { ...transaction, productId: "com.other.premium" }, "Production"), "Unknown Apple product");
});

Deno.test("new subscriptions require a valid account token", () => {
  assertEquals(appleBindingError(notification, { ...transaction, appAccountToken: "caller-selected-user" }, "Production"), "Invalid Apple account token");
  assertEquals(appleBindingError(notification, { ...transaction, appAccountToken: undefined }, "Production"), "Missing Apple account token");
});

Deno.test("sandbox notifications remain isolated to the sandbox endpoint", () => {
  const sandboxNotification = { ...notification, data: { ...notification.data, environment: "Sandbox" } };
  const sandboxTransaction = { ...transaction, environment: "Sandbox" };
  assertEquals(appleBindingError(sandboxNotification, sandboxTransaction, "Sandbox"), null);
  assertEquals(appleBindingError(sandboxNotification, sandboxTransaction, "Production"), "Wrong Apple environment");
});

Deno.test("Apple millisecond dates must be real dates", () => {
  assertEquals(appleDate(0), null);
  assertEquals(appleDate("not-a-date"), null);
  assertEquals(appleDate(1700000000000), "2023-11-14T22:13:20.000Z");
});
