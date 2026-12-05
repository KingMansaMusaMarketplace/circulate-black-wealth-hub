import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@14.21.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { z } from "https://deno.land/x/zod@v3.22.4/mod.ts";
import { invoicePaymentRule } from "./invoice-rules.ts";

// CORS configuration with origin validation
const getAllowedOrigins = (): string[] => {
  const origins = Deno.env.get('ALLOWED_ORIGINS');
  if (origins) {
    return origins.split(',').map(o => o.trim());
  }
  return [
    'https://agoclnqfyinwjxdmjnns.lovableproject.com',
    'https://lovable.dev',
    'http://localhost:5173',
    'http://localhost:3000'
  ];
};

const getCorsHeaders = (req: Request): Record<string, string> => {
  const origin = req.headers.get('origin') || '';
  const allowedOrigins = getAllowedOrigins();
  const isAllowed = allowedOrigins.includes(origin) || allowedOrigins.includes('*');
  
  return {
    'Access-Control-Allow-Origin': isAllowed ? origin : allowedOrigins[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-csrf-token',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };
};

// Platform fee percentage (adjustable per business tier)
const DEFAULT_PLATFORM_FEE_PERCENTAGE = 2.50; // 2.5%

// Input validation schema
const paymentIntentSchema = z.object({
  businessId: z.string().uuid(),
  // The amount is never taken from the caller: it comes from a bill the business created.
  invoiceId: z.string().uuid(),
  description: z.string().max(500).optional().default("Payment"),
  customerEmail: z.string().email().max(255).optional(),
  customerName: z.string().max(100).optional(),
  metadata: z.record(z.string()).optional().default({}),
});

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      throw new Error("Missing authorization header");
    }

    const token = authHeader.replace("Bearer ", "");
    
    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? ""
    );

    const { data: { user }, error: userError } = await supabaseClient.auth.getUser(token);
    if (userError || !user) {
      throw new Error("User not authenticated");
    }

    // Parse and validate input
    const rawBody = await req.json();
    const parseResult = paymentIntentSchema.safeParse(rawBody);
    
    if (!parseResult.success) {
      console.error("Validation failed:", parseResult.error.errors);
      return new Response(
        JSON.stringify({ error: "Invalid request data" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    
    const { businessId, invoiceId, customerName } = parseResult.data;

    const admin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );
    const { data: invoice } = await admin
      .from("invoices")
      .select("id, business_id, customer_email, total_amount, amount, status, invoice_number")
      .eq("id", invoiceId)
      .maybeSingle();

    const callerEmail = user.email || "";
    const rule = invoicePaymentRule(invoice, businessId, callerEmail);
    if (rule === "not_found") {
      return new Response(JSON.stringify({ error: "Bill not found" }), {
        status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (rule === "not_payable") {
      return new Response(JSON.stringify({ error: "This bill can no longer be paid" }), {
        status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (rule === "invalid_amount") {
      return new Response(JSON.stringify({ error: "This bill has an invalid amount" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (!invoice) {
      return new Response(JSON.stringify({ error: "Bill not found" }), {
        status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const amount = Number(invoice.total_amount ?? invoice.amount);
    const description = `Invoice ${invoice.invoice_number || invoice.id}`.slice(0, 500);
    const customerEmail = user.email;
    // Caller metadata is informational only: keep a few short notes and never let it
    // override server-controlled keys or mark anything as purchased/fulfilled.
    const metadata: Record<string, string> = {};
    for (const [k, v] of Object.entries(parseResult.data.metadata || {}).slice(0, 5)) {
      if (/^[a-z0-9_]{1,30}$/i.test(k)) metadata[`note_${k}`] = String(v).slice(0, 200);
    }

    // Get business Stripe account
    const { data: paymentAccount, error: accountError } = await admin
      .from("business_payment_accounts")
      .select("stripe_account_id, account_status, charges_enabled")
      .eq("business_id", businessId)
      .single();

    if (accountError || !paymentAccount) {
      throw new Error("Business payment account not found. Please set up Stripe Connect first.");
    }

    if (paymentAccount.account_status !== "active" || !paymentAccount.charges_enabled) {
      throw new Error("Business account is not ready to accept payments");
    }


    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") || "", {
      apiVersion: "2023-10-16",
    });

    // An invoice pays once: reuse a payment already started for it instead of charging again.
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    const { data: priorRows } = await admin
      .from("platform_transactions")
      .select("stripe_payment_intent_id")
      .eq("business_id", businessId)
      .eq("status", "pending")
      .eq("metadata->>invoice_id", invoice.id)
      .order("created_at", { ascending: false })
      .limit(1);
    const priorId = priorRows?.[0]?.stripe_payment_intent_id;
    if (priorId) {
      let prior: Stripe.PaymentIntent | null = null;
      try { prior = await stripe.paymentIntents.retrieve(priorId); } catch { prior = null; }
      if (!prior) {
        return json({ error: "We couldn't confirm this bill's payment status. Please try again in a moment." }, 503);
      }
      if (prior.status === "succeeded") {
        await admin.from("invoices").update({ status: "paid", paid_date: new Date().toISOString().slice(0, 10) })
          .eq("id", invoice.id).not("status", "in", "(paid,refunded)");
        return json({ error: "This bill has already been paid." }, 409);
      }
      if (prior.status === "processing") {
        return json({ error: "A payment for this bill is already being processed." }, 409);
      }
      if (prior.status !== "canceled") {
        return json({
          clientSecret: prior.client_secret,
          paymentIntentId: prior.id,
          amount: prior.amount / 100,
          platformFee: (prior.application_fee_amount ?? 0) / 100,
          businessAmount: (prior.amount - (prior.application_fee_amount ?? 0)) / 100,
          reused: true,
        });
      }
    }

    // Calculate platform fee
    const amountInCents = Math.round(amount * 100);
    const platformFeeInCents = Math.round(amountInCents * (DEFAULT_PLATFORM_FEE_PERCENTAGE / 100));
    const businessAmountInCents = amountInCents - platformFeeInCents;

    // Create payment intent with application fee (platform fee)
    const paymentIntent = await stripe.paymentIntents.create({
      amount: amountInCents,
      currency: "usd",
      application_fee_amount: platformFeeInCents,
      transfer_data: {
        destination: paymentAccount.stripe_account_id,
      },
      description,
      metadata: {
        ...metadata,
        business_id: businessId,
        customer_id: user.id,
        invoice_id: invoice.id,
        kind: "invoice_payment_to_business",
      },
      receipt_email: customerEmail,
    });

    // Record transaction with the server client and never ignore a missing record:
    // the webhook relies on this row to reconcile the customer's payment.
    const { error: transactionError } = await admin
      .from("platform_transactions")
      .insert({
        business_id: businessId,
        customer_id: user.id,
        stripe_payment_intent_id: paymentIntent.id,
        amount_total: amount,
        amount_business: businessAmountInCents / 100,
        amount_platform_fee: platformFeeInCents / 100,
        platform_fee_percentage: DEFAULT_PLATFORM_FEE_PERCENTAGE,
        status: "pending",
        description,
        customer_email: customerEmail || user.email,
        customer_name: customerName,
        metadata: { ...metadata, invoice_id: invoice.id, kind: "invoice_payment_to_business" },
      });
    if (transactionError) {
      console.error("Transaction record failed for payment intent", paymentIntent.id, transactionError.message);
      try { await stripe.paymentIntents.cancel(paymentIntent.id); } catch (cancelError) {
        console.error("Payment intent cancellation also failed", paymentIntent.id, cancelError);
      }
      return json({ error: "We couldn't record this payment safely. No payment was started; please try again." }, 503);
    }

    return new Response(
      JSON.stringify({ 
        clientSecret: paymentIntent.client_secret,
        paymentIntentId: paymentIntent.id,
        amount: amount,
        platformFee: platformFeeInCents / 100,
        businessAmount: businessAmountInCents / 100,
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      }
    );
  } catch (error) {
    console.error("Create payment intent error:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? (error as Error).message : "Unknown error" }),
      {
        headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
        status: 500,
      }
    );
  }
});
