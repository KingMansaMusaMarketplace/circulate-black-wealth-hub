import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { importX509, jwtVerify, decodeProtectedHeader } from "https://esm.sh/jose@5.9.6";
import * as x509 from "https://esm.sh/@peculiar/x509@1.11.0";
import {
  appleBindingError,
  appleDate,
  APPLE_TRANSACTION_NOTIFICATIONS,
  type AppleEnvironment,
  type AppleNotification,
  type AppleTransaction,
} from "./apple-notification.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-csrf-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const APPLE_ROOT_CA_G3 = "MIICQzCCAcmgAwIBAgIILcX8iNLFS5UwCgYIKoZIzj0EAwMwZzEbMBkGA1UEAwwSQXBwbGUgUm9vdCBDQSAtIEczMSYwJAYDVQQLDB1BcHBsZSBDZXJ0aWZpY2F0aW9uIEF1dGhvcml0eTETMBEGA1UECgwKQXBwbGUgSW5jLjELMAkGA1UEBhMCVVMwHhcNMTQwNDMwMTgxOTA2WhcNMzkwNDMwMTgxOTA2WjBnMRswGQYDVQQDDBJBcHBsZSBSb290IENBIC0gRzMxJjAkBgNVBAsMHUFwcGxlIENlcnRpZmljYXRpb24gQXV0aG9yaXR5MRMwEQYDVQQKDApBcHBsZSBJbmMuMQswCQYDVQQGEwJVUzB2MBAGByqGSM49AgEGBSuBBAAiA2IABJjpLz1AcqTtkyJygRMc3RCV8cWjTnHcFBbZDuWmBSp3ZHtfTjjTuxxEtX/1H7YyYl3J6YRbTzBPEVoA/VhYDKX1DyxNB0cTddqXl5dvMVztK517IDvYuVTZXpmkOlEKMaNCMEAwHQYDVR0OBBYEFLuw3qFYM4iapIqZ3r6966/ayySrMA8GA1UdEwEB/wQFMAMBAf8wDgYDVR0PAQH/BAQDAgEGMAoGCCqGSM49BAMDA2gAMGUCMQCD6cHEFl4aXTQY2e3v9GwOAEZLuN+yRhHFD/3meoyhpmvOwgPUnPWTxnS4at+qIxUCMG1mihDK1A3UT82NQz60imOlM27jbdoXt2QfyFMm+YhidDkLF1vLUagM6BgD56KyKA==";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

async function verifyCertChain(chain: string[]): Promise<void> {
  if (chain.length < 2 || chain[chain.length - 1].replace(/\s/g, "") !== APPLE_ROOT_CA_G3) {
    throw new Error("Apple certificate chain is not rooted at Apple Root CA G3");
  }
  const certificates = chain.map((value) => new x509.X509Certificate(value));
  const now = new Date();
  for (const certificate of certificates) {
    if (now < certificate.notBefore || now > certificate.notAfter) throw new Error("Apple certificate is expired or not yet valid");
  }
  for (let index = 0; index < certificates.length - 1; index++) {
    const valid = await certificates[index].verify({ publicKey: await certificates[index + 1].publicKey.export() });
    if (!valid) throw new Error("Apple certificate chain signature verification failed");
  }
}

async function verifyAppleSignedPayload(signedPayload: unknown): Promise<Record<string, unknown>> {
  if (typeof signedPayload !== "string" || !signedPayload) throw new Error("Missing Apple signed payload");
  const header = decodeProtectedHeader(signedPayload) as { alg?: string; x5c?: string[] };
  if (header.alg !== "ES256" || !header.x5c?.length) throw new Error("Invalid Apple signing header");
  await verifyCertChain(header.x5c);
  const leafPem = `-----BEGIN CERTIFICATE-----\n${header.x5c[0]}\n-----END CERTIFICATE-----`;
  const key = await importX509(leafPem, "ES256");
  const { payload } = await jwtVerify(signedPayload, key);
  return payload as Record<string, unknown>;
}

function requiredTransactionFields(transaction: AppleTransaction): { transactionId: string; purchaseDate: string; expiresDate: string } {
  if (typeof transaction.transactionId !== "string" || !transaction.transactionId) throw new Error("Missing Apple transaction ID");
  const purchaseDate = appleDate(transaction.purchaseDate);
  const expiresDate = appleDate(transaction.expiresDate);
  if (!purchaseDate || !expiresDate) throw new Error("Invalid Apple transaction dates");
  return { transactionId: transaction.transactionId, purchaseDate, expiresDate };
}

export async function handleAppleWebhook(req: Request, environment: AppleEnvironment): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const raw = await req.json().catch(() => ({}));
    let notification: AppleNotification;
    try {
      notification = await verifyAppleSignedPayload(raw?.signedPayload) as AppleNotification;
    } catch (error) {
      console.error(`[APPLE-${environment}] Signature verification failed`, error instanceof Error ? error.message : error);
      return json({ error: "Invalid Apple signature" }, 401);
    }

    const type = String(notification.notificationType || "");
    const signedTransaction = notification.data?.signedTransactionInfo;
    const transaction = signedTransaction
      ? await verifyAppleSignedPayload(signedTransaction) as AppleTransaction
      : null;
    const bindingError = appleBindingError(notification, transaction, environment);
    if (bindingError) return json({ error: bindingError }, 400);

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } },
    );

    if (APPLE_TRANSACTION_NOTIFICATIONS.has(type) && transaction) {
      const originalId = String(transaction.originalTransactionId);
      const { data: existingRows, error: existingError } = await supabase
        .from("apple_subscriptions")
        .select("user_id")
        .eq("original_transaction_id", originalId)
        .limit(1);
      if (existingError) throw existingError;
      const existingOwner = existingRows?.[0]?.user_id as string | undefined;
      const tokenOwner = typeof transaction.appAccountToken === "string" ? transaction.appAccountToken : undefined;
      if (existingOwner && tokenOwner && existingOwner !== tokenOwner) return json({ error: "Apple purchase belongs to another account" }, 409);
      const userId = existingOwner || tokenOwner;
      if (!userId) return json({ error: "Apple purchase has no verified account" }, 400);

      if (type === "SUBSCRIBED" || type === "DID_RENEW") {
        const fields = requiredTransactionFields(transaction);
        const { error } = await supabase.from("apple_subscriptions").upsert({
          user_id: userId,
          product_id: String(transaction.productId),
          transaction_id: fields.transactionId,
          original_transaction_id: originalId,
          purchase_date: fields.purchaseDate,
          expires_date: fields.expiresDate,
          receipt_data: String(signedTransaction),
          environment,
          status: "active",
          auto_renew_status: true,
          cancellation_date: null,
          updated_at: new Date().toISOString(),
        }, { onConflict: "transaction_id" });
        if (error) throw error;
      } else {
        const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (type === "EXPIRED" || type === "GRACE_PERIOD_EXPIRED") {
          update.status = "expired";
          update.expires_date = appleDate(transaction.expiresDate) || new Date().toISOString();
        } else if (type === "REFUND") {
          update.status = "cancelled";
          update.cancellation_date = new Date().toISOString();
        } else if (type === "DID_CHANGE_RENEWAL_STATUS") {
          let renewal: Record<string, unknown> = {};
          if (notification.data?.signedRenewalInfo) renewal = await verifyAppleSignedPayload(notification.data.signedRenewalInfo);
          const autoRenew = renewal.autoRenewStatus ?? (transaction as Record<string, unknown>).autoRenewStatus;
          if (autoRenew !== 0 && autoRenew !== 1) return json({ error: "Missing Apple renewal status" }, 400);
          update.auto_renew_status = autoRenew === 1;
        }
        const { error } = await supabase.from("apple_subscriptions").update(update).eq("original_transaction_id", originalId).eq("user_id", userId);
        if (error) throw error;
      }
    }

    const { error: auditError } = await supabase.from("subscription_notifications").insert({
      notification_type: type || "UNKNOWN",
      subtype: typeof notification.subtype === "string" ? notification.subtype : null,
      payload: notification,
      processed_at: new Date().toISOString(),
      source: "apple",
      environment,
    });
    if (auditError) throw auditError;
    return json({ received: true, environment });
  } catch (error) {
    console.error(`[APPLE-${environment}] Processing failed`, error instanceof Error ? error.message : error);
    return json({ error: "Apple notification could not be processed" }, 500);
  }
}
