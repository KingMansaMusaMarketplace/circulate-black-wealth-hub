import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { Resend } from "npm:resend@2.0.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { requireAuth, authErrorResponse } from "../_shared/auth-guard.ts";

const esc = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');


/**
 * Send B2B Invitation Edge Function
 * Invites discovered businesses to join the 1325.AI platform.
 * Requires an authenticated caller and applies a per-user hourly rate limit
 * so the transactional-email pipeline cannot be used as an open relay.
 */

const resend = new Resend(Deno.env.get("RESEND_API_KEY"));

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-csrf-token",
};

interface InvitationRequest {
  businessName: string;
  businessEmail: string;
  inviterName: string;
  inviterBusinessName?: string;
  category: string;
  personalMessage?: string;
  leadId?: string;
  invitationToken?: string;
}

// Simple per-user rate limit: max 20 invitations/hour per authenticated caller.
const RATE_LIMIT_PER_HOUR = 20;
const rateLimitCache = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(userId: string): boolean {
  const now = Date.now();
  const entry = rateLimitCache.get(userId);
  if (!entry || entry.resetAt < now) {
    rateLimitCache.set(userId, { count: 1, resetAt: now + 60 * 60 * 1000 });
    return true;
  }
  if (entry.count >= RATE_LIMIT_PER_HOUR) return false;
  entry.count += 1;
  return true;
}

const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Require an authenticated caller
    const authResult = await requireAuth(req, corsHeaders);
    if (!authResult.authenticated || !authResult.userId) {
      return authErrorResponse(authResult, corsHeaders);
    }
    if (!checkRateLimit(authResult.userId)) {
      return new Response(
        JSON.stringify({ error: "Too many invitations sent. Please try again later." }),
        { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const {
      businessName,
      businessEmail,
      inviterName,
      inviterBusinessName,
      category,
      personalMessage,
      leadId,
      invitationToken
    }: InvitationRequest = await req.json();

    // Validate required fields
    if (!businessName?.trim() || !businessEmail?.trim()) {
      console.error("Missing required invitation fields");
      return new Response(
        JSON.stringify({ error: "Business name and email are required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Validate email format (RFC 5322 compliant)
    const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
    if (!emailRegex.test(businessEmail)) {
      console.error("Invalid invitation email format");
      return new Response(
        JSON.stringify({ error: "Invalid email address" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    
    // Only verified business owners (or admins) may send branded invitations,
    // and the inviter identity comes from the server, not the request.
    const guardClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const [{ data: ownedBiz }, { data: isAdmin }, { data: inviterProfile }] = await Promise.all([
      guardClient.from("businesses").select("business_name").eq("owner_id", authResult.userId).limit(1).maybeSingle(),
      guardClient.rpc("has_role", { _user_id: authResult.userId, _role: "admin" }),
      guardClient.from("profiles").select("full_name").eq("id", authResult.userId).maybeSingle(),
    ]);
    if (!ownedBiz && !isAdmin) {
      return new Response(
        JSON.stringify({ error: "Only business owners can send invitations" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Everyone — admins included — may only invite a lead that already exists
    // in our system, and the recipient address always comes from that stored
    // lead, never from the request body. Non-admins get at most 3 invitations
    // per lead and cannot re-invite converted leads.
    if (!leadId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(leadId)) {
      return new Response(
        JSON.stringify({ error: "Invitations can only be sent to businesses already in our leads list" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    const { data: lead } = await guardClient
      .from("b2b_external_leads")
      .select("business_name, category, owner_email, contact_info, invitation_count, is_converted, discovered_by_user_id")
      .eq("id", leadId)
      .maybeSingle();
    const storedEmail = String(lead?.owner_email || (lead?.contact_info as any)?.email || "").trim();
    if (!lead || !storedEmail || !emailRegex.test(storedEmail)) {
      return new Response(
        JSON.stringify({ error: "This business can't be invited" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    if (!isAdmin && lead.discovered_by_user_id !== authResult.userId) {
      return new Response(
        JSON.stringify({ error: "This business can't be invited" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    if (!isAdmin && (lead.is_converted || (lead.invitation_count ?? 0) >= 3)) {
      return new Response(
        JSON.stringify({ error: "This business can't be invited" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    const recipientEmail = storedEmail;

    // Sanitize inputs to prevent XSS in emails
    // The business name and category shown in the email come from the saved lead, never from the request.
    const sanitizedBusinessName = String((lead as any).business_name || '').replace(/[<>]/g, '').slice(0, 120) || 'there';
    const leadCategory = String((lead as any).category || '').replace(/[<>]/g, '').slice(0, 80);
    const sanitizedInviterName = String((inviterProfile as any)?.full_name || '').replace(/[<>]/g, '').slice(0, 80) || 'A 1325.AI member';
    const sanitizedInviterBusinessName = ownedBiz?.business_name?.replace(/[<>]/g, '').slice(0, 120);
    // Only admins may add a personal note; other senders get the standard platform message.
    const sanitizedPersonalMessage = isAdmin ? personalMessage?.replace(/[<>]/g, '').replace(/https?:\/\/\S+/gi, '').slice(0, 500) : undefined;

    console.log(`Sending B2B invitation to: ${sanitizedBusinessName}`);

    // Build signup URL with UTM params for tracking
    const utmParams = new URLSearchParams({
      utm_source: 'b2b_invitation',
      utm_medium: 'email',
      utm_campaign: 'lead_discovery',
      utm_content: leadCategory || 'general',
      ...(leadId && { lead_id: leadId }),
      ...(invitationToken && { token: invitationToken })
    });
    
    const signupUrl = `https://1325.ai/business/signup?${utmParams.toString()}`;
    
    // Build tracking pixel URL for open tracking
    const trackingPixelUrl = invitationToken 
      ? `https://agoclnqfyinwjxdmjnns.supabase.co/functions/v1/track-invitation?token=${encodeURIComponent(invitationToken)}&action=open`
      : null;

    const clickTrackingUrl = invitationToken
      ? `https://agoclnqfyinwjxdmjnns.supabase.co/functions/v1/track-invitation?token=${encodeURIComponent(invitationToken)}&action=click&redirect=${encodeURIComponent(signupUrl)}`
      : signupUrl;
    
    const emailResponse = await resend.emails.send({
      from: "Thomas at 1325.AI <Partner@1325.AI>",
      to: [recipientEmail],
      subject: `${sanitizedInviterName.replace(/[\r\n]+/g, " ")} invites you to join the 1325.AI B2B Marketplace`,
      html: `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>Join 1325.AI</title>
        </head>
        <body style="margin: 0; padding: 0; background-color: #0f172a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
          ${trackingPixelUrl ? `<img src="${esc(trackingPixelUrl)}" width="1" height="1" style="display:none;" alt="" />` : ''}
          <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #0f172a; padding: 40px 20px;">
            <tr>
              <td align="center">
                <table width="100%" max-width="600" cellpadding="0" cellspacing="0" style="max-width: 600px;">
                  <!-- Header -->
                  <tr>
                    <td style="text-align: center; padding-bottom: 30px;">
                      <h1 style="color: #f59e0b; font-size: 28px; margin: 0;">1325.AI</h1>
                      <p style="color: #94a3b8; font-size: 14px; margin: 5px 0 0 0;">B2B Marketplace</p>
                    </td>
                  </tr>
                  
                  <!-- Main Content -->
                  <tr>
                    <td style="background: linear-gradient(135deg, #1e293b 0%, #0f172a 100%); border-radius: 16px; padding: 40px; border: 1px solid rgba(255,255,255,0.1);">
                      <h2 style="color: #ffffff; font-size: 24px; margin: 0 0 20px 0;">
                        Hello ${esc(sanitizedBusinessName)}! 👋
                      </h2>
                      
                      <p style="color: #cbd5e1; font-size: 16px; line-height: 1.6; margin: 0 0 20px 0;">
                        <strong style="color: #f59e0b;">${sanitizedInviterName}</strong>${sanitizedInviterBusinessName ? ` from <strong style="color: #f59e0b;">${sanitizedInviterBusinessName}</strong>` : ''} 
                        discovered your business while searching for <strong style="color: #3b82f6;">${esc(leadCategory || 'business services')}</strong> suppliers 
                        and thinks you'd be a great fit for our community!
                      </p>
                      
                      ${sanitizedPersonalMessage ? `
                      <div style="background-color: rgba(59, 130, 246, 0.1); border-left: 4px solid #3b82f6; padding: 15px; margin: 20px 0; border-radius: 0 8px 8px 0;">
                        <p style="color: #93c5fd; font-size: 14px; margin: 0; font-style: italic;">
                          "${sanitizedPersonalMessage}"
                        </p>
                        <p style="color: #64748b; font-size: 12px; margin: 10px 0 0 0;">— ${sanitizedInviterName}</p>
                      </div>
                      ` : ''}
                      
                      <div style="background-color: rgba(245, 158, 11, 0.1); border-radius: 12px; padding: 20px; margin: 25px 0;">
                        <h3 style="color: #f59e0b; font-size: 18px; margin: 0 0 15px 0;">Why Join 1325.AI?</h3>
                        <ul style="color: #cbd5e1; font-size: 14px; line-height: 1.8; margin: 0; padding-left: 20px;">
                          <li><strong>Connect with community businesses</strong> actively seeking suppliers like you</li>
                          <li><strong>Keep money circulating</strong> in our community 6x longer</li>
                          <li><strong>Access B2B opportunities</strong> from verified member businesses</li>
                          <li><strong>Build lasting partnerships</strong> with businesses that share your values</li>
                        </ul>
                      </div>
                      
                      <div style="text-align: center; margin: 30px 0;">
                        <a href="${esc(clickTrackingUrl)}" style="display: inline-block; background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%); color: #0f172a; text-decoration: none; padding: 16px 40px; font-size: 16px; font-weight: 600; border-radius: 8px;">
                          Join the Marketplace →
                        </a>
                      </div>
                      
                      <p style="color: #64748b; font-size: 13px; text-align: center; margin: 25px 0 0 0;">
                        It's free to create a business profile and list your capabilities.
                      </p>
                    </td>
                  </tr>
                  
                  <!-- Footer -->
                  <tr>
                    <td style="text-align: center; padding-top: 30px;">
                      <p style="color: #475569; font-size: 12px; margin: 0;">
                        © ${new Date().getFullYear()} 1325.AI. All rights reserved.
                      </p>
                      <p style="color: #475569; font-size: 11px; margin: 10px 0 0 0;">
                        You received this email because a member discovered your business through our platform.
                      </p>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
        </body>
        </html>
      `,
    });

    console.log("B2B invitation email sent successfully:", emailResponse);

    return new Response(
      JSON.stringify({ success: true, messageId: emailResponse.data?.id }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: any) {
    console.error("Error in send-b2b-invitation function:", error);
    return new Response(
      JSON.stringify({ error: (error as Error).message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
};

serve(handler);
