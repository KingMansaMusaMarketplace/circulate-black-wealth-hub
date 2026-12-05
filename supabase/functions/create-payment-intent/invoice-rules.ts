export interface InvoicePaymentRecord {
  business_id: string;
  customer_email: string;
  total_amount: number | string;
  amount: number | string;
  status: string;
}

export type InvoicePaymentRule = "ok" | "not_found" | "not_payable" | "invalid_amount";

/** The signed-in customer's email must match the business-created bill. */
export function invoicePaymentRule(
  invoice: InvoicePaymentRecord | null,
  businessId: string,
  callerEmail: string,
): InvoicePaymentRule {
  const billEmail = (invoice?.customer_email || "").trim().toLowerCase();
  const identity = callerEmail.trim().toLowerCase();
  if (!invoice || invoice.business_id !== businessId || !identity || billEmail !== identity) return "not_found";
  if (["paid", "cancelled", "void", "refunded"].includes(String(invoice.status || "").toLowerCase())) return "not_payable";
  const amount = Number(invoice.total_amount ?? invoice.amount);
  if (!Number.isFinite(amount) || amount < 0.5 || amount > 10000) return "invalid_amount";
  return "ok";
}
