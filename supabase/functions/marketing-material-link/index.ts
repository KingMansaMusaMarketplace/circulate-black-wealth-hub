import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3';
import { LINK_SECONDS, MATERIALS_BUCKET, mayOpen, storagePath } from './rules.ts';

// The marketing files storage is closed to everyone but administrators. This function is the only
// way other signed-in people get a file: it checks the material is switched on, then hands out a
// one-minute link.
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-csrf-token', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const Body = z.object({ id: z.string().uuid() });

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply({ error: 'Use POST.' }, 405);
  try {
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return reply({ error: 'Invalid request.', fields: parsed.error.flatten().fieldErrors }, 400);
    const db = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false } });
    const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    const who = jwt ? await db.auth.getUser(jwt) : null;
    const userId = who && !who.error ? who.data.user?.id ?? '' : '';
    if (!userId) return reply({ error: 'Please sign in to download this file.' }, 401);
    const role = await db.rpc('has_role', { _user_id: userId, _role: 'admin' });
    const admin = !role.error && role.data === true;
    const row = await db.from('marketing_materials').select('file_path,is_active').eq('id', parsed.data.id).maybeSingle();
    if (row.error) return reply({ error: 'Could not check this file. Please retry.' }, 503);
    if (!mayOpen(true, admin, row.data)) return reply({ error: 'This file is not available.' }, 404);
    const path = storagePath(row.data?.file_path);
    if (!path) return reply({ error: 'This file is not available.' }, 404);
    const link = await db.storage.from(MATERIALS_BUCKET).createSignedUrl(path, LINK_SECONDS);
    if (link.error || !link.data?.signedUrl) return reply({ error: 'This file is not available.' }, 404);
    return reply({ url: link.data.signedUrl });
  } catch {
    return reply({ error: 'Could not open this file. Please retry.' }, 503);
  }
});
