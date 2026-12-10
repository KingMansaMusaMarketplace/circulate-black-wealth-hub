import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { SIGNATURE_HTML } from "../_shared/email-signature.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { Resend } from "npm:resend@2.0.0";
import { requireAdmin } from "../_shared/auth-guard.ts";

const resendApiKey = Deno.env.get("RESEND_API_KEY");
const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-csrf-token",
};

interface OutreachEmailRequest {
  prospect_id: string;
  template_id?: string;
  subject?: string;
  body?: string;
  performed_by: string;
}

const handler = async (req: Request): Promise<Response> => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authResult = await requireAdmin(req, corsHeaders);
    if (!authResult.authenticated) {
      return new Response(JSON.stringify({ error: authResult.error }), {
        status: authResult.status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!resendApiKey) {
      throw new Error("RESEND_API_KEY is not configured");
    }

    const resend = new Resend(resendApiKey);
    const supabase = createClient(supabaseUrl, supabaseServiceKey) as any;

    const { prospect_id, template_id, subject, body, performed_by }: OutreachEmailRequest = await req.json();

    console.log(`[send-sponsor-outreach-email] Sending to prospect: ${prospect_id}`);

    // Get prospect details
    const { data: prospect, error: prospectError } = await supabase
      .from('sponsor_prospects')
      .select('*')
      .eq('id', prospect_id)
      .single();

    if (prospectError || !prospect) {
      throw new Error(`Prospect not found: ${prospectError?.message}`);
    }

    if (!prospect.primary_contact_email) {
      throw new Error('Prospect has no email address');
    }

    // Free-typed admin content is treated as plain text: HTML is escaped, links
    // and scripts can't be injected, and length is capped.
    const escHtml = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    let emailSubject = subject ? String(subject).replace(/[\r\n<>]/g, ' ').slice(0, 200) : subject;
    let emailBody = body
      ? `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.6;color:#333">${
          escHtml(String(body).slice(0, 10000)).split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, '<br/>')}</p>`).join('')
        }</div>`
      : body;

    // If template_id provided, use that template
    if (template_id) {
      const { data: template, error: templateError } = await supabase
        .from('sponsor_email_templates')
        .select('*')
        .eq('id', template_id)
        .single();

      if (templateError || !template) {
        throw new Error(`Template not found: ${templateError?.message}`);
      }

      emailSubject = template.subject;
      emailBody = template.body;
    }

    // Personalize the email. Prospect fields can come from public inquiry
    // forms, so they are escaped for the HTML body and stripped of line breaks
    // and angle brackets for the subject — they can only ever appear as text.
    const field = (v: unknown, fallback = '', max = 200) =>
      String(v ?? '').trim().slice(0, max) || fallback;
    const subjectField = (v: unknown, fallback = '') =>
      field(v, fallback).replace(/[\r\n<>]/g, ' ');
    const htmlField = (v: unknown, fallback = '') => escHtml(field(v, fallback));

    const personalizedSubject = (emailSubject || 'Partnership Opportunity with 1325.AI')
      .replace(/{{company_name}}/g, () => subjectField(prospect.company_name))
      .replace(/{{contact_name}}/g, () => subjectField(prospect.primary_contact_name, 'there'))
      .replace(/{{contact_title}}/g, () => subjectField(prospect.primary_contact_title))
      .replace(/{{industry}}/g, () => subjectField(prospect.industry))
      .replace(/[\r\n]/g, ' ')
      .slice(0, 250);

    const personalizedBody = (emailBody || getDefaultOutreachBody())
      .replace(/{{company_name}}/g, () => htmlField(prospect.company_name))
      .replace(/{{contact_name}}/g, () => htmlField(prospect.primary_contact_name, 'there'))
      .replace(/{{contact_title}}/g, () => htmlField(prospect.primary_contact_title))
      .replace(/{{industry}}/g, () => htmlField(prospect.industry))
      .replace(/{{expected_tier}}/g, () => htmlField(prospect.expected_tier, 'Partner'));

    // Generate tracking pixel ID
    const trackingId = crypto.randomUUID();

    // Add tracking pixel to email
    const trackingPixel = `<img src="${supabaseUrl}/functions/v1/track-sponsor-email-open?id=${trackingId}" width="1" height="1" style="display:none" />`;
    const signed = personalizedBody.includes('</body>')
      ? personalizedBody.replace('</body>', `${SIGNATURE_HTML}</body>`)
      : personalizedBody + SIGNATURE_HTML;
    const bodyWithTracking = signed + trackingPixel;

    // Send the email
    const { data: emailResult, error: emailError } = await resend.emails.send({
      from: "Thomas at 1325.AI <Partner@1325.AI>",
      reply_to: "Partner@1325.AI",
      to: [prospect.primary_contact_email],
      subject: personalizedSubject,
      html: bodyWithTracking,
    });

    if (emailError) {
      throw new Error(`Failed to send email: ${emailError.message}`);
    }

    console.log(`[send-sponsor-outreach-email] Email sent: ${emailResult?.id}`);

    // Log the activity
    const { error: activityError } = await supabase
      .from('sponsor_outreach_activities')
      .insert({
        prospect_id,
        activity_type: 'email',
        subject: personalizedSubject,
        body: personalizedBody,
        performed_by: authResult.userId ?? performed_by,
        completed_at: new Date().toISOString(),
        is_completed: true,
        outcome: 'sent',
      });

    if (activityError) {
      console.error('Failed to log activity:', activityError);
    }

    // Update prospect last contact
    await supabase
      .from('sponsor_prospects')
      .update({
        last_contact_at: new Date().toISOString(),
        pipeline_stage: prospect.pipeline_stage === 'research' ? 'contacted' : prospect.pipeline_stage,
      })
      .eq('id', prospect_id);

    return new Response(
      JSON.stringify({ 
        success: true, 
        emailId: emailResult?.id,
        trackingId 
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error: any) {
    console.error("[send-sponsor-outreach-email] Error:", error);
    return new Response(
      JSON.stringify({ error: "An internal error occurred while sending the outreach email." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
};

function getDefaultOutreachBody(): string {
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
  <p>Hi {{contact_name}},</p>
  
  <p>I hope this email finds you well. I'm reaching out from <strong>1325.AI</strong>, the fastest-growing platform connecting brands with community businesses and conscious consumers.</p>
  
  <p>Given {{company_name}}'s commitment to diversity and inclusion, I thought you'd be interested in exploring a sponsorship partnership that could:</p>
  
  <ul>
    <li>🎯 Reach our engaged community of 50,000+ users</li>
    <li>💼 Support 500+ verified community businesses</li>
    <li>📊 Generate measurable impact reports for your DEI initiatives</li>
    <li>🏆 Showcase your brand's commitment to economic equity</li>
  </ul>
  
  <p>Our {{expected_tier}} sponsorship tier might be a great fit for {{company_name}}. I'd love to schedule a brief call to discuss how we can create a mutually beneficial partnership.</p>
  
  <p>Would you have 15 minutes this week or next for a quick chat?</p>
  
  <p>Best regards,</p>
  
  <hr style="border: none; border-top: 1px solid #ddd; margin: 20px 0;">
  
  <p style="font-size: 12px; color: #999;">
    © 2026 1325.AI. Empowering economic equity through community.
  </p>
</body>
</html>
  `;
}

serve(handler);
