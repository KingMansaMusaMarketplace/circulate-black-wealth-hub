import { createClient } from 'npm:@supabase/supabase-js@2';
import { PLAY_LINK_SECONDS, TRAINING_BUCKET, TRAINING_PATH, makePlayTicket, readPlayTicket, videoPermission } from './rules.ts';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-csrf-token, x-hc-preview-token, x-hc-preview-device', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const SECRET = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (req.method === 'GET') {
    // The player asks here for every piece of the video. Access is rechecked each time, so a
    // revoked or expired viewer loses playback within about a minute instead of keeping a long link.
    try {
      const ticket = await readPlayTicket(SECRET, new URL(req.url).searchParams.get('play'));
      if (!ticket) return reply({ error: 'Your approved private viewing is required.' }, 403);
      const db = createClient(Deno.env.get('SUPABASE_URL') ?? '', SECRET, { auth: { persistSession: false } });
      let ok = false;
      if (ticket.kind === 'admin') {
        const role = await db.rpc('has_role', { _user_id: ticket.subject, _role: 'admin' });
        ok = !role.error && role.data === true;
      } else {
        const row = await db.from('hc_access_requests').select('first_entered_at,nda_accepted_at,viewing_expires_at').eq('id', ticket.subject).eq('status', 'approved').is('revoked_at', null).maybeSingle();
        ok = !row.error && !!row.data?.first_entered_at && !!row.data.nda_accepted_at && !!row.data.viewing_expires_at && Date.parse(row.data.viewing_expires_at) > Date.now();
      }
      if (!ok) return reply({ error: 'Your approved private viewing is required.' }, 403);
      const link = await db.storage.from(TRAINING_BUCKET).createSignedUrl(TRAINING_PATH, PLAY_LINK_SECONDS);
      if (link.error || !link.data) return reply({ error: 'Could not open the private video.' }, 503);
      return new Response(null, { status: 302, headers: { ...cors, Location: link.data.signedUrl, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
    } catch { return reply({ error: 'Could not open the private video. Please retry.' }, 503); }
  }
  if (req.method !== 'POST') return reply({ error: 'Use POST.' }, 405);
  try {
    const body = await req.json();
    if (body?.action !== 'watch' && body?.action !== 'upload') return reply({ error: 'Invalid action.' }, 400);
    const db = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false } });
    let admin = false;
    let adminId = '';
    let grantId = '';
    const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (jwt) {
      const { data, error } = await db.auth.getUser(jwt);
      if (!error && data.user) {
        const role = await db.rpc('has_role', { _user_id: data.user.id, _role: 'admin' });
        admin = !role.error && role.data === true;
        if (admin) adminId = data.user.id;
      }
    }
    let grant = null;
    if (!admin && body.action === 'watch' && typeof body.token === 'string' && /^[a-f0-9]{48}$/.test(body.token) && typeof body.device === 'string' && /^[a-f0-9]{32}$/.test(body.device)) {
      // Media requests never start a visit or accept confidentiality on the visitor's behalf.
      const row = await db.from('hc_access_requests').select('id,first_entered_at,nda_accepted_at,viewing_expires_at').eq('access_token', body.token).eq('device_id', body.device).eq('status', 'approved').is('revoked_at', null).maybeSingle();
      if (!row.error && row.data?.first_entered_at && row.data.nda_accepted_at) {
        const checked = await db.rpc('hc_verify_preview_access', { p_token: body.token, p_device: body.device, p_end: false });
        if (!checked.error && checked.data?.ok === true) { grant = { ok: true, viewing_expires_at: row.data.viewing_expires_at }; grantId = row.data.id; }
      }
    }
    const permission = videoPermission(body.action, admin, grant);
    if (!permission.allowed) return reply({ error: 'Your approved private viewing is required.' }, 403);
    const storage = db.storage.from(TRAINING_BUCKET);
    if (body.action === 'upload') {
      const result = await storage.createSignedUploadUrl(TRAINING_PATH, { upsert: true });
      if (result.error || !result.data) return reply({ error: 'Could not prepare the private upload.' }, 503);
      return reply({ token: result.data.token, path: TRAINING_PATH });
    }
    const listing = await storage.list('pilot', { search: 'clinical-captioned.mp4', limit: 10 });
    if (listing.error) return reply({ error: 'Could not check the private video.' }, 503);
    if (!listing.data.some(file => file.name === 'clinical-captioned.mp4')) return reply({ available: false, admin });
    const subject = admin ? adminId : grantId;
    if (!subject) return reply({ error: 'Your approved private viewing is required.' }, 403);
    // The ticket only lets the player ask; every request above rechecks approval before any video is sent.
    const lifetime = admin ? 1800 : Math.min(3600, Math.floor((Date.parse(grant!.viewing_expires_at) - Date.now()) / 1000));
    const ticket = await makePlayTicket(SECRET, { kind: admin ? 'admin' : 'guest', subject, exp: Date.now() + lifetime * 1000 });
    const base = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/$/, '');
    return reply({ available: true, admin, url: `${base}/functions/v1/health-training-video?play=${encodeURIComponent(ticket)}` });
  } catch { return reply({ error: 'Could not prepare the private video. Please retry.' }, 503); }
});