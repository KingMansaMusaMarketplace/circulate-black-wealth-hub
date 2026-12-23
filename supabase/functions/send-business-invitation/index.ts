import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { Resend } from "npm:resend@2.0.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireAuth, isServiceRoleCaller, authErrorResponse, escapeHtml } from "../_shared/auth-guard.ts";

const esc = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');


const resend = new Resend(Deno.env.get("RESEND_API_KEY"));

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-csrf-token",
};

interface InvitationRequest {
  invitationId: string;
  email: string;
  businessName?: string;
  message?: string;
  inviterName?: string;
}

const handler = async (req: Request): Promise<Response> => {
  // Handle CORS preflight requests
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { invitationId, inviterName: rawInviterName }: InvitationRequest = await req.json();
    // Bound caller-supplied display name: plain text, no links/markup, max 60 chars.
    const inviterName = typeof rawInviterName === "string"
      ? rawInviterName.replace(/[\u0000-\u001F<>]/g, "").replace(/https?:\/\/\S+/gi, "").trim().slice(0, 60)
      : "";

    // Create Supabase client to get invitation details
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey) as any;

    // Get the invitation token
    const { data: invitation, error: invError } = await supabase
      .from("business_invitations")
      .select("invitation_token, invitee_email, invitee_business_name, message, inviter_user_id")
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

    // Recipient and content come from the stored invitation, never from the request body.
    const email = recipient;
    const businessName = invitation.invitee_business_name
      ? escapeHtml(invitation.invitee_business_name)
      : undefined;
    // The personal note is plain text only: links are removed and the length is capped.
    const noteText = String(invitation.message ?? "")
      .replace(/(?:https?:\/\/|www\.)\S+/gi, "").replace(/[\u0000-\u0008\u000B-\u001F]/g, "").trim().slice(0, 500);
    const message = noteText ? escapeHtml(noteText) : undefined;
    console.log("Sending business invitation", { invitationId });

    const signupUrl = `${Deno.env.get("SITE_URL") || "https://1325.ai"}/business-signup?invite=${invitation.invitation_token}`;

    const personalMessage = message 
      ? `<p style="background-color: #f8f9fa; padding: 16px; border-radius: 8px; border-left: 4px solid #d4a017; margin: 20px 0;">
          <strong>Personal message from ${escapeHtml(inviterName || "a community member")}:</strong><br/>
          ${message}
        </p>`
      : "";

    const emailResponse = await resend.emails.send({
      from: "Thomas at 1325.AI <Partner@1325.AI>",
      to: [email],
      subject: `You're Invited to Join 1325.AI${businessName ? ` - ${businessName}` : ""}`,
      html: `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
        </head>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
          
          <div style="text-align: center; margin-bottom: 30px;">
            <h1 style="color: #1a365d; margin-bottom: 10px;">🏛️ 1325.AI</h1>
            <p style="color: #666; font-size: 14px;">The Premier Directory for Community Businesses</p>
          </div>

          <div style="background: linear-gradient(135deg, #1a365d 0%, #2d4a6f 100%); color: white; padding: 30px; border-radius: 12px; text-align: center; margin-bottom: 30px;">
            <h2 style="margin: 0 0 10px 0; font-size: 24px;">You're Invited! 🎉</h2>
            ${businessName ? `<p style="margin: 0; opacity: 0.9;">for ${esc(businessName)}</p>` : ""}
          </div>

          <p>Hello${businessName ? ` from ${esc(businessName)}` : ""},</p>

          <p>${esc(inviterName || "A community member")} thinks your business would be a great addition to <strong>1325.AI</strong> - the growing platform connecting customers with community businesses across the country.</p>

          ${personalMessage}

          <h3 style="color: #1a365d;">Why Join Our Platform?</h3>
          <ul style="padding-left: 20px;">
            <li>📈 <strong>Increase Visibility</strong> - Get discovered by customers actively seeking community businesses</li>
            <li>🤝 <strong>B2B Connections</strong> - Network with other businesses for partnerships and suppliers</li>
            <li>⭐ <strong>Build Trust</strong> - Verified business badges and customer reviews</li>
            <li>💰 <strong>Loyalty Programs</strong> - Tools to retain customers and grow revenue</li>
            <li>🌍 <strong>Join a Community</strong> - Be part of a supportive network of entrepreneurs</li>
          </ul>

          <div style="text-align: center; margin: 30px 0;">
            <a href="${signupUrl}" style="display: inline-block; background: linear-gradient(135deg, #d4a017 0%, #f5c842 100%); color: #1a365d; padding: 16px 32px; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 16px;">
              Claim Your Free Listing →
            </a>
          </div>

          <p style="text-align: center; color: #666; font-size: 14px;">
            It only takes 5 minutes to set up your business profile.
          </p>

          <hr style="border: none; border-top: 1px solid #eee; margin: 30px 0;">

          <p style="color: #888; font-size: 12px; text-align: center;">
            This invitation was sent by ${esc(inviterName || "a member")} of 1325.AI.<br/>
            If you believe this was sent in error, you can safely ignore this email.
          </p>

        </body>
        </html>
      `,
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
