// Read-only lookup against athenahealth's PREVIEW sandbox, test practice 195900 only.
// Made-up test patients; nothing is saved, nothing is written back, no chart words logged.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders as sdkCorsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { authorizeClinicalPreview } from '../_shared/clinical-preview-auth.ts';
import { ATHENA_BASE, ATHENA_PRACTICE, ATHENA_SCOPE, athenaVisitPaths, clinicalNoteTitleResources, encounterVisitResources, parseAthenaRequest } from './rules.ts';

const corsHeaders = { ...sdkCorsHeaders, 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-csrf-token, x-hc-preview-token, x-hc-preview-device' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
let cached: { token: string; until: number } | null = null;

async function athenaToken(): Promise<string | null> {
  if (cached && cached.until > Date.now()) return cached.token;
  const id = Deno.env.get('ATHENA_PREVIEW_CLIENT_ID'), secret = Deno.env.get('ATHENA_PREVIEW_CLIENT_SECRET');
  if (!id || !secret) return null;
  const r = await fetch(`${ATHENA_BASE}/oauth2/v1/token`, { method: 'POST', headers: { Authorization: `Basic ${btoa(`${id}:${secret}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'client_credentials', scope: ATHENA_SCOPE }) });
  const j = await r.json().catch(() => null);
  if (!r.ok || typeof j?.access_token !== 'string') { console.log('athena token', r.status); return null; }
  cached = { token: j.access_token, until: Date.now() + (Math.max(60, Number(j.expires_in) || 3600) - 120) * 1000 };
  return cached.token;
}

async function fhir(token: string, path: string) {
  const r = await fetch(`${ATHENA_BASE}/fhir/r4/${path}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/fhir+json' } });
  if (!r.ok) { await r.body?.cancel(); console.log('athena fhir', path.split('?')[0], r.status); return null; }
  return await r.json();
}
// deno-lint-ignore no-explicit-any
const entries = (b: any) => (b?.entry ?? []).map((e: any) => e.resource).filter(Boolean);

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
    if (!member) return json({ error: 'Only pilot clinic members can use the athenahealth test sandbox.' }, 403);

    const parsed = parseAthenaRequest(await req.json().catch(() => null));
    if (!parsed) return json({ error: 'Type a test last name (letters only), for example Doe.' }, 400);
    const token = await athenaToken();
    if (!token) return json({ error: 'The athenahealth test sandbox is not reachable right now.' }, 503);
    const practice = `ah-practice=Organization/a-1.Practice-${ATHENA_PRACTICE}`;

    if (parsed.action === 'search') {
      const b = await fhir(token, `Patient?name=${encodeURIComponent(parsed.family)}&${practice}&_count=20`);
      if (!b) return json({ error: 'The test sandbox did not answer. Try again.' }, 502);
      return json({ patients: entries(b).slice(0, 20) });
    }
    const id = parsed.patientId;
    const patient = await fhir(token, `Patient/${id}`);
    if (!patient) return json({ error: 'That test patient could not be opened.' }, 404);
    const visitPaths = athenaVisitPaths(id);
    const [cond, meds, alg, cr, encounters, noteTitles] = await Promise.all([
      fhir(token, `Condition?patient=${id}&_count=100`),
      fhir(token, `MedicationRequest?patient=${id}&intent=order&_count=100`),
      fhir(token, `AllergyIntolerance?patient=${id}&_count=50`),
      fhir(token, `Observation?patient=${id}&code=http://loinc.org|2160-0&_count=20`),
      fhir(token, visitPaths.encounters),
      fhir(token, visitPaths.noteTitles),
    ]);
    return json({ patient, resources: [...entries(cond), ...entries(meds), ...entries(alg), ...entries(cr), ...encounterVisitResources(encounters), ...clinicalNoteTitleResources(noteTitles)], availability: { conditions: cond !== null, medicines: meds !== null, allergies: alg !== null, laboratories: cr !== null, visits: encounters !== null, noteTitles: noteTitles !== null } });
  } catch (e) {
    console.error('athena sandbox failed', e instanceof Error ? e.name : 'unknown');
    return json({ error: 'The athenahealth test sandbox is not available right now.' }, 500);
  }
});
