// Rehearsal visit scribe: turns the words of a ROLE-PLAYED visit with a MADE-UP test
// patient into draft note lines for the clinician to review. The words go straight to
// 1325.AI's own OpenAI organization (the one named in the BAA request), never through
// Lovable AI. Nothing is stored and the words are never logged. Every line must carry an
// exact quote from the conversation; lines the conversation does not back up are dropped.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders as sdkCorsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { authorizeClinicalPreview } from '../_shared/clinical-preview-auth.ts';
import { buildClinicalScribePrompt } from '../_shared/kayla-brain.ts';
import { canDraftVisit, checkTranscript, isTestPatient, keepSupported, lineCount, makeRateLimiter, openAiHeaders, type ScribeDraft } from './rules.ts';

const corsHeaders = { ...sdkCorsHeaders, 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-csrf-token, x-hc-preview-token, x-hc-preview-device' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const allow = makeRateLimiter();
const MODEL = 'gpt-6-astra';
const RequestSchema = z.object({ clinic_id: z.string().uuid(), patient_id: z.string().uuid(), transcript: z.string() }).strict();
const Line = z.object({ text: z.string(), quote: z.string() });
const DraftSchema = z.object({ visit_reason: z.string(), subjective: z.array(Line), objective: z.array(Line), assessment: z.array(Line), plan: z.array(Line), open_questions: z.array(z.string()) });
const line = { type: 'object', additionalProperties: false, properties: { text: { type: 'string' }, quote: { type: 'string' } }, required: ['text', 'quote'] };
const lines = { type: 'array', items: line };
const schema = { type: 'object', additionalProperties: false, properties: { visit_reason: { type: 'string' }, subjective: lines, objective: lines, assessment: lines, plan: lines, open_questions: { type: 'array', items: { type: 'string' } } }, required: ['visit_reason', 'subjective', 'objective', 'assessment', 'plan', 'open_questions'] };

async function readStream(response: Response): Promise<string> {
  if (!response.body) throw new Error('empty stream');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '', output = '';
  const consume = (row: string) => {
    if (!row.startsWith('data:')) return;
    const payload = row.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    const event = JSON.parse(payload);
    if (event.type === 'error' || event.type === 'response.failed' || event.type === 'response.incomplete') throw new Error('stream failed');
    if (event.type === 'response.output_text.delta') output += event.delta ?? '';
  };
  for (;;) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const rows = buffer.split('\n'); buffer = rows.pop() ?? '';
    rows.forEach(consume);
    if (done) break;
  }
  if (buffer.trim()) consume(buffer);
  if (!output.trim()) throw new Error('empty output');
  return output;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  try {
    const auth = req.headers.get('Authorization');
    if (!auth?.startsWith('Bearer ')) return json({ error: 'Please sign in again, then try the visit scribe.' }, 401);
    const url = Deno.env.get('SUPABASE_URL'), anon = Deno.env.get('SUPABASE_ANON_KEY'), serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const headers = openAiHeaders(Deno.env.get('OPENAI_API_KEY') ?? '', Deno.env.get('OPENAI_ORG_ID'), Deno.env.get('OPENAI_PROJECT_ID'));
    if (!url || !anon || !serviceKey || !headers) return json({ error: 'The visit scribe is not set up yet. You can still type the note.' }, 503);

    const caller = createClient(url, anon, { global: { headers: { Authorization: auth, 'x-hc-preview-token': req.headers.get('x-hc-preview-token') ?? '', 'x-hc-preview-device': req.headers.get('x-hc-preview-device') ?? '' } } });
    const { data: userData, error: authError } = await caller.auth.getUser();
    if (authError || !userData.user) return json({ error: 'Please sign in again, then try the visit scribe.' }, 401);
    const service = createClient(url, serviceKey, { auth: { persistSession: false } });
    if (!await authorizeClinicalPreview(service, req, userData.user)) return json({ error: 'The visit scribe needs a current approved viewing on your approved device.' }, 403);

    const parsed = RequestSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: 'The visit words did not arrive. Please record again.', fields: parsed.error.flatten().fieldErrors }, 400);
    const { clinic_id: clinicId, patient_id: patientId } = parsed.data;
    const { data: member } = await caller.from('hc_members').select('role').eq('clinic_id', clinicId).eq('user_id', userData.user.id).maybeSingle();
    if (!member) return json({ error: 'The visit scribe is only for members of this pilot clinic.' }, 403);
    if (!canDraftVisit(member.role)) return json({ error: 'Only the clinic owner, a doctor or a nurse can use the visit scribe.' }, 403);
    // The server, not the screen, confirms this is a made-up test patient.
    const { data: patient, error: patientError } = await caller.from('hc_pilot_patients').select('is_real').eq('clinic_id', clinicId).eq('id', patientId).maybeSingle();
    if (patientError || !isTestPatient(patient)) return json({ error: 'The visit scribe is only for made-up test patients. Please type instead.' }, 403);
    const checked = checkTranscript(parsed.data.transcript);
    if (!checked.ok) return json({ error: checked.error }, 400);
    if (!allow(userData.user.id)) return json({ error: 'Too many drafts in a short time. Wait a few minutes and try again.' }, 429);

    const ai = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST', headers,
      body: JSON.stringify({
        model: MODEL, stream: true, store: false, reasoning: { effort: 'medium' },
        input: [{ role: 'system', content: buildClinicalScribePrompt() }, { role: 'user', content: checked.transcript }],
        text: { format: { type: 'json_schema', name: 'rehearsal_visit_note', strict: true, schema } },
      }),
    });
    // Status and size only — never the words.
    console.log('pilot scribe', { status: ai.status, chars: checked.transcript.length, org: ai.headers.get('openai-organization') });
    if (!ai.ok) {
      await ai.body?.cancel();
      return json({ error: ai.status === 429 || ai.status >= 500 ? 'Kayla is busy. Wait a moment and try again.' : 'Kayla could not draft the note. You can still type it.' }, 503);
    }
    const raw = DraftSchema.parse(JSON.parse(await readStream(ai))) as ScribeDraft;
    const { draft, dropped } = keepSupported(raw, checked.transcript);
    console.log('pilot scribe result', { lines: lineCount(draft), dropped, questions: draft.open_questions.length });
    return json({ draft, dropped, model: MODEL });
  } catch (error) {
    console.error('pilot scribe failed', error instanceof Error ? error.name : 'unknown');
    return json({ error: 'Kayla could not draft the note. Nothing was kept. You can still type it.' }, 502);
  }
});
