import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { Resend } from "npm:resend@2.0.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireAuth, isServiceRoleCaller, authErrorResponse } from "../_shared/auth-guard.ts";
import { INVITATION_SUBJECT, invitationHtml, invitationSignupUrl } from "./content.ts";

const resend = new Resend(Deno.env.get("RESEND_API_KEY"));

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-csrf-token",
};

const handler = async (req: Request): Promise<Response> => {
  // Handle CORS preflight requests
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { invitationId } = await req.json();
    if (typeof invitationId !== "string" || !/^[0-9a-f-]{36}$/i.test(invitationId)) {
      return new Response(JSON.stringify({ error: "Invalid invitation" }),
        { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } });
    }

    // Create Supabase client to get invitation details
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey) as any;

    // Get the invitation token
    const { data: invitation, error: invError } = await supabase
      .from("business_invitations")
      .select("invitation_token, invitee_email, inviter_user_id")
      .eq("id", invitationId)
      .single();

    if (invError || !invitation) {
      console.error("Error fetching invitation:", invError);
      throw new Error("Failed to fetch invitation details");
    }

    // Only the person who created the invitation (or an internal service call) can send it.
    if (!isServiceRoleCaller(req)) {
      const auth = await requireAuth(req, corsHeaders);
      if (!auth.authenticated) return authErrorResponse(auth, corsHeaders);
      if (invitation.inviter_user_id !== auth.userId) {
        return new Response(
          JSON.stringify({ error: "Forbidden" }),
          { status: 403, headers: { "Content-Type": "application/json", ...corsHeaders } }
        );
      }
    }

    const refuse = (status: number, error: string) => new Response(
      JSON.stringify({ error }),
      { status, headers: { "Content-Type": "application/json", ...corsHeaders } },
    );
    const recipient = String(invitation.invitee_email ?? "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient) || recipient.length > 254) {
      return refuse(400, "That email address is not valid");
    }
    // Only members with a confirmed email of their own can invite others.
    const { data: inviter } = await supabase.auth.admin.getUserById(invitation.inviter_user_id);
    if (!inviter?.user?.email_confirmed_at) return refuse(403, "Confirm your own email before inviting others");
    // Never email someone who asked not to hear from us, or whose address bounced.
    const [{ data: optedOut }, { data: suppressed }] = await Promise.all([
      supabase.from("claim_email_optouts").select("id").ilike("email", recipient).limit(1),
      supabase.from("suppressed_emails").select("id").ilike("email", recipient).limit(1),
    ]);
    if (optedOut?.length || suppressed?.length) return refuse(409, "This address cannot receive invitations");
    // One invitation per address, and at most ten invitation emails a day per member.
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const [{ count: sentToday }, { count: alreadyInvited }] = await Promise.all([
      supabase.from("business_invitations").select("id", { count: "exact", head: true })
        .eq("inviter_user_id", invitation.inviter_user_id).gte("email_sent_at", dayAgo),
      supabase.from("business_invitations").select("id", { count: "exact", head: true })
        .ilike("invitee_email", recipient).not("email_sent_at", "is", null),
    ]);
    if ((alreadyInvited ?? 0) > 0) return refuse(409, "This business has already been invited");
    if ((sentToday ?? 0) >= 10) return refuse(429, "You have reached today's limit of 10 invitations");

    // Each invitation is emailed once only, so it cannot be used to message someone repeatedly.
    const claimedAt = new Date().toISOString();
    const { data: claimedRows } = await supabase
      .from("business_invitations")
      .update({ email_sent_at: claimedAt })
      .eq("id", invitationId)
      .is("email_sent_at", null)
      .select("id");
    if (!claimedRows?.length) {
      return new Response(
        JSON.stringify({ error: "This invitation has already been sent" }),
        { status: 409, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    // The recipient comes from the stored invitation; the wording is fixed (see content.ts).
    const email = recipient;
    console.log("Sending business invitation", { invitationId });

    const signupUrl = invitationSignupUrl(Deno.env.get("SITE_URL"), invitation.invitation_token);

    const emailResponse = await resend.emails.send({
      from: "Thomas at 1325.AI <Partner@1325.AI>",
      to: [email],
      subject: INVITATION_SUBJECT,
      html: invitationHtml(signupUrl),
    });

    if (emailResponse.error || !emailResponse.data?.id) {
      // An explicit provider refusal is not a sent invitation. Keep ambiguous
      // transport failures claimed to avoid potentially sending twice.
      await supabase.from("business_invitations")
        .update({ email_sent_at: null })
        .eq("id", invitationId)
        .eq("email_sent_at", claimedAt);
      return refuse(502, "The email service did not accept this invitation. Please try again.");
    }

    console.log("Invitation email accepted", { invitationId });

    return new Response(JSON.stringify({ success: true, emailResponse }), {
      status: 200,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  } catch (error: any) {
    console.error("Error in send-business-invitation function:", error);
    return new Response(
      JSON.stringify({ error: (error as Error).message }),
      {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      }
    );
  }
};

serve(handler);
