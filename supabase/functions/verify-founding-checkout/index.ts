import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@14.21.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-csrf-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const log = (step: string, details?: unknown) =>
  console.log(
    `[VERIFY-FOUNDING-CHECKOUT] ${step}${details ? ` - ${JSON.stringify(details)}` : ""}`,
  );

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeKey) throw new Error("STRIPE_SECRET_KEY is not configured");

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("No authorization header");

    const supabaseAuthClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } },
    );
    const token = authHeader.replace("Bearer ", "");
    const { data: userData, error: userError } =
      await supabaseAuthClient.auth.getUser(token);
    if (userError || !userData.user) {
      log("Auth failed", { userError: userError?.message });
      return new Response(
        JSON.stringify({
          error:
            "We couldn't confirm your sign-in. Please sign in again and reload this page — your payment is safe.",
        }),
        {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }
    const user = userData.user;


    const body = await req.json().catch(() => ({}));
    const sessionId = body?.session_id as string | undefined;
    if (!sessionId || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) {
      return new Response(JSON.stringify({ error: "SESSION_NOT_ELIGIBLE" }), {
        status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const stripe = new Stripe(stripeKey, { apiVersion: "2023-10-16" });
    let session: Stripe.Checkout.Session;
    try {
      session = await stripe.checkout.sessions.retrieve(sessionId);
    } catch {
      return new Response(JSON.stringify({ error: "SESSION_NOT_ELIGIBLE" }), {
        status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Only a founding-offer checkout created for THIS user can claim a slot.
    const metadataUserId = session.metadata?.user_id;
    if (!metadataUserId || metadataUserId !== user.id) {
      return new Response(JSON.stringify({ error: "SESSION_NOT_ELIGIBLE" }), {
        status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (session.payment_status !== "paid") {
      log("Payment not completed", { status: session.payment_status });
      return new Response(
        JSON.stringify({ error: "PAYMENT_NOT_COMPLETED" }),
        {
          status: 402,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const subscriptionId =
      typeof session.subscription === "string"
        ? session.subscription
        : session.subscription?.id;
    const customerId =
      typeof session.customer === "string"
        ? session.customer
        : session.customer?.id;
    if (!subscriptionId || !customerId) {
      throw new Error("Missing subscription or customer on session");
    }

    if (session.metadata?.tier !== "kayla_pro_founders" || session.mode !== "subscription") {
      return new Response(JSON.stringify({ error: "SESSION_NOT_ELIGIBLE" }), {
        status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const items = await stripe.checkout.sessions.listLineItems(sessionId, { limit: 5 });
    if (!items.data.some((li) => li.price?.id === "price_1TRNO1AsptTW1mCm7jTSG7CL")) {
      return new Response(JSON.stringify({ error: "SESSION_NOT_ELIGIBLE" }), {
        status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    // Confirm directly with Stripe that the subscription is really live and belongs to this checkout's customer.
    const sub = await stripe.subscriptions.retrieve(subscriptionId);
    const subCustomer = typeof sub.customer === "string" ? sub.customer : sub.customer?.id;
    if (!["active", "trialing"].includes(sub.status) || subCustomer !== customerId) {
      return new Response(JSON.stringify({ error: "SESSION_NOT_ELIGIBLE" }), {
        status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const businessId = session.metadata?.business_id || null;

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } },
    );

    const { data: slot, error: claimError } = await supabaseAdmin.rpc(
      "claim_founding_slot",
      {
        _user_id: user.id,
        _business_id: businessId || null,
        _stripe_subscription_id: subscriptionId,
        _stripe_customer_id: customerId,
      },
    );

    if (claimError) {
      log("Claim failed", { claimError });
      const isFull = String(claimError.message ?? "").includes(
        "FOUNDING_SLOTS_FULL",
      );
      return new Response(
        JSON.stringify({
          error: isFull ? "SLOTS_FULL" : "CLAIM_FAILED",
        }),
        {
          status: isFull ? 409 : 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    log("Slot claimed", { slot, userId: user.id });

    return new Response(
      JSON.stringify({ slot_number: slot, success: true }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log("ERROR", { message });
    return new Response(JSON.stringify({ error: "Could not verify your founding checkout. Please contact support." }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
