// Stedi clearinghouse TEST mode: eligibility checks for Stedi's published mock members only.
// Fixed scenarios, test key only, nothing saved, no names or member numbers returned or logged.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders as sdkCorsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { authorizeClinicalPreview } from '../_shared/clinical-preview-auth.ts';
import { STEDI_SCENARIOS, STEDI_URL, buildStediBody, parseStediRequest, summarizeEligibility } from './rules.ts';

const corsHeaders = { ...sdkCorsHeaders, 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-csrf-token, x-hc-preview-token, x-hc-preview-device' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  try {
    const auth = req.headers.get('Authorization');
    if (!auth?.startsWith('Bearer ')) return json({ error: 'Please sign in again.' }, 401);
    const url = Deno.env.get('SUPABASE_URL')!, anon = Deno.env.get('SUPABASE_ANON_KEY')!, serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const caller = createClient(url, anon, { global: { headers: { Authorization: auth, 'x-hc-preview-token': req.headers.get('x-hc-preview-token') ?? '', 'x-hc-preview-device': req.headers.get('x-hc-preview-device') ?? '' } } });
    const { data: u, error } = await caller.auth.getUser();
    if (error || !u.user) return json({ error: 'Please sign in again.' }, 401);
    const service = createClient(url, serviceKey, { auth: { persistSession: false } });
    if (!await authorizeClinicalPreview(service, req, u.user)) return json({ error: 'This needs a current approved viewing on your approved device.' }, 403);
    const { data: member } = await caller.from('hc_members').select('role').eq('user_id', u.user.id).limit(1).maybeSingle();
    if (!member) return json({ error: 'Only pilot clinic members can use the Stedi test clearinghouse.' }, 403);

    const id = parseStediRequest(await req.json().catch(() => null));
    if (!id) return json({ error: 'Pick one of the Stedi test members.' }, 400);
    const key = Deno.env.get('STEDI_TEST_API_KEY');
    if (!key) return json({ error: 'The Stedi test connection is not set up yet.' }, 503);

    const r = await fetch(STEDI_URL, { method: 'POST', headers: { Authorization: `Key ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(buildStediBody(id)) });
    const body = await r.json().catch(() => null);
    if (!r.ok && !body?.benefitsInformation) { console.log('stedi eligibility', r.status); return json({ error: 'Stedi’s test system did not accept the check. Try again shortly.' }, 502); }
    return json({ scenario: id, payer: STEDI_SCENARIOS[id].payer, checkedAt: new Date().toISOString(), summary: summarizeEligibility(body) });
  } catch (e) {
    console.error('stedi sandbox failed', e instanceof Error ? e.name : 'unknown');
    return json({ error: 'The Stedi test clearinghouse is not available right now.' }, 500);
  }
});
