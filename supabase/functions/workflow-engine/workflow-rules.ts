export const STATUS_TABLES = new Set(["customers", "bookings", "business_needs", "b2b_connections"]);

export type StatusOwnership = "business" | "connection" | null;

/** Status changes are limited to records linked to the workflow's authorized business. */
export function statusOwnership(table: unknown): StatusOwnership {
  if (typeof table !== "string" || !STATUS_TABLES.has(table)) return null;
  return table === "b2b_connections" ? "connection" : "business";
}
