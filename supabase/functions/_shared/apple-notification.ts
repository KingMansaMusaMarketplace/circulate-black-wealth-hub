export const APPLE_BUNDLE_ID = "com.mansamusamarketplace.app";
export const APPLE_PRODUCT_IDS = [
  "com.mansamusa.essentials.monthly",
  "com.mansamusa.starter.monthly",
] as const;

export type AppleEnvironment = "Production" | "Sandbox";
export interface AppleNotificationData {
  bundleId?: unknown;
  environment?: unknown;
  signedTransactionInfo?: unknown;
  signedRenewalInfo?: unknown;
}
export interface AppleTransaction {
  originalTransactionId?: unknown;
  transactionId?: unknown;
  appAccountToken?: unknown;
  bundleId?: unknown;
  productId?: unknown;
  environment?: unknown;
  purchaseDate?: unknown;
  expiresDate?: unknown;
}
export interface AppleNotification {
  notificationType?: unknown;
  subtype?: unknown;
  data?: AppleNotificationData;
}

export const APPLE_TRANSACTION_NOTIFICATIONS = new Set([
  "SUBSCRIBED",
  "DID_RENEW",
  "EXPIRED",
  "GRACE_PERIOD_EXPIRED",
  "DID_CHANGE_RENEWAL_STATUS",
  "REFUND",
]);

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

/** Bind every state change to this app, an allowed product, and the endpoint's environment. */
export function appleBindingError(
  notification: AppleNotification,
  transaction: AppleTransaction | null,
  expectedEnvironment: AppleEnvironment,
): string | null {
  const type = String(notification.notificationType || "");
  if (!APPLE_TRANSACTION_NOTIFICATIONS.has(type)) return null;
  if (!transaction) return "Missing verified Apple transaction";
  if (notification.data?.bundleId !== APPLE_BUNDLE_ID || transaction.bundleId !== APPLE_BUNDLE_ID) return "Wrong Apple app";
  if (notification.data?.environment !== expectedEnvironment || transaction.environment !== expectedEnvironment) return "Wrong Apple environment";
  if (typeof transaction.productId !== "string" || !APPLE_PRODUCT_IDS.includes(transaction.productId as typeof APPLE_PRODUCT_IDS[number])) return "Unknown Apple product";
  if (typeof transaction.originalTransactionId !== "string" || !transaction.originalTransactionId) return "Missing Apple original transaction";
  if (transaction.appAccountToken != null && !isUuid(transaction.appAccountToken)) return "Invalid Apple account token";
  if (type === "SUBSCRIBED" && !isUuid(transaction.appAccountToken)) return "Missing Apple account token";
  return null;
}

export function appleDate(value: unknown): string | null {
  const milliseconds = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(milliseconds) || milliseconds <= 0) return null;
  const date = new Date(milliseconds);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
