import { createClient } from 'npm:@supabase/supabase-js@2'
import { requireAuth, authErrorResponse } from '../_shared/auth-guard.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-csrf-token',
}

interface NotifyRequest {
  businessId: string
  requestId: string
  senderName: string
  subject: string
}

// In-memory rate limit (per cold-start instance): max 5 calls per user per minute
const rateLimitMap = new Map<string, { count: number; resetAt: number }>()
function checkRateLimit(userId: string): boolean {
  const now = Date.now()
  const entry = rateLimitMap.get(userId)
  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(userId, { count: 1, resetAt: now + 60_000 })
    return true
  }
  if (entry.count >= 5) return false
  entry.count++
  return true
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    // Require authenticated user
    const auth = await requireAuth(req, corsHeaders)
    if (!auth.authenticated) return authErrorResponse(auth, corsHeaders)

    if (!checkRateLimit(auth.userId!)) {
      return new Response(
        JSON.stringify({ error: 'Rate limit exceeded. Try again in a minute.' }),
        { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    const supabase = createClient(supabaseUrl, supabaseServiceKey) as any

    const { businessId, requestId, senderName, subject }: NotifyRequest = await req.json()

    // Sanitize and bound input length
    const safeSenderName = String(senderName || '').slice(0, 100).trim()
    const safeSubject = String(subject || '').slice(0, 200).trim()
    if (!safeSenderName || !safeSubject) {
      return new Response(
        JSON.stringify({ error: 'Invalid sender name or subject' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (!businessId || !senderName || !subject || typeof requestId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId)) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Only notify about a message that was actually just saved for this business.
    const since = new Date(Date.now() - 10 * 60 * 1000).toISOString()
    // Each saved message can notify the owner once only, so the email cannot be re-sent on demand.
    const { data: claimed } = await supabase
      .from('business_contact_requests')
      .update({ owner_notified_at: new Date().toISOString() })
      // The private message number is known only to the person who just sent it.
      .eq('id', requestId)
      .eq('business_id', businessId)
      .gte('created_at', since)
      .is('owner_notified_at', null)
      .select('id, sender_name, subject')
    const savedRequest = claimed?.[0]
    if (!savedRequest) {
      return new Response(
        JSON.stringify({ error: 'No recent message found for this business' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Get business owner info
    const { data: business, error: businessError } = await supabase
      .from('businesses')
      .select('business_name, owner_id, email')
      .eq('id', businessId)
      .single()

    if (businessError || !business) {
      console.error('Business not found:', businessError)
      return new Response(
        JSON.stringify({ error: 'Business not found' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Get owner's email from profiles if business email not set
    let recipientEmail = business.email
    if (!recipientEmail) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('email')
        .eq('id', business.owner_id)
        .single()
      recipientEmail = profile?.email
    }

    if (!recipientEmail) {
      console.log('No recipient email found for business:', businessId)
      return new Response(
        JSON.stringify({ success: true, message: 'No email to notify' }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Send notification via Lovable transactional email infrastructure
    const { error: sendError } = await supabase.functions.invoke('send-transactional-email', {
      body: {
        templateName: 'business-contact-notification',
        recipientEmail,
        idempotencyKey: `biz-contact-${businessId}-${Date.now()}`,
        templateData: {
          businessName: business.business_name,
          senderName: String(savedRequest.sender_name || safeSenderName).slice(0, 100),
          subject: String(savedRequest.subject || safeSubject).slice(0, 200),
        },
      },
    })

    if (sendError) {
      console.error('Failed to send notification email:', sendError)
    }

    return new Response(
      JSON.stringify({ success: true }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (error) {
    console.error('Error in notify-business-contact:', error)
    return new Response(
      JSON.stringify({ error: (error as Error).message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
