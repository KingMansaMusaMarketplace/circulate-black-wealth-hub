import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { Resend } from "https://esm.sh/resend@2.0.0";
import { z } from "https://esm.sh/zod@3.23.8";
import { accessRequestEmail, approvedContent, confirmationPage } from './confirmation.ts';
import { decisionCookieName, validDecisionSubmission } from './decision-confirmation.ts';
import { clinicalEmailRouting } from './email-routing.ts';

import { administerDecision } from './admin-decision.ts';
import { sendClinicalApproval } from './approval-email.ts';
import { requestNotification } from './notification-result.ts';
import { validateCsrf } from '../_shared/csrf-guard.ts';
import { viewingMinutes } from './viewing-duration.ts';
import { emailWasAccepted } from './confirmation.ts';
import { overDailyLimit } from './request-limit.ts';
import { INVITE_ROLES, INVITE_ROLE_LABELS, NEEDS_NEW_REQUEST, resendAllowed, staffInviteEmail } from './staff-invite.ts';
import { ALERT_FRESH_MINUTES, ALERT_MAX_RECIPIENTS, alertDue, teamAlertEmail } from './team-alert.ts';
import { authorizeClinicalPreview } from '../_shared/clinical-preview-auth.ts';
import { CODE_MINUTES, MAX_ATTEMPTS, MAX_SENDS_PER_HOUR, hashSigninCode, isSigninCode, newSigninCode, sameHash, sendAllowed, signinCodeEmail } from './signin-code.ts';
import { DEMO_APPOINTMENTS, DEMO_PATIENTS, DEMO_CASES } from './demo-data.ts';
import { CALL_AUDIO } from './call-audio.ts';
import { SAMPLE_VISITS } from '../_shared/clinical-sample-visits.ts';
import { CLINICAL_PREVIEW_FIXTURES } from '../_shared/clinical-preview-fixtures.ts';

const cors = {
  ...corsHeaders,
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-csrf-token, x-hc-preview-token, x-hc-preview-device",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const FN_URL = `${Deno.env.get("SUPABASE_URL")}/functions/v1/health-access`;

const db = createClient(Deno.env.get("SUPABASE_URL") ?? '', Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? '');
const resend = new Resend(Deno.env.get("RESEND_API_KEY"));

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] ?? c));
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
const page = (title: string, msg: string) => new Response(
  confirmationPage(title, msg),
  { headers: { ...cors, "Content-Type": "text/html; charset=utf-8" } },
);

const Request = z.object({
  action: z.literal("request"),
  full_name: z.string().trim().min(2).max(120),
  organization: z.string().trim().min(2).max(160),
  role: z.string().trim().min(2).max(80),
  work_email: z.string().trim().email().max(255),
  phone: z.string().trim().min(7).max(40),
  nda: z.literal(true),
  source: z.literal("pilot").optional(),
  specialty: z.string().trim().min(2).max(80).optional(),
  practice_location: z.string().trim().min(2).max(120).optional(),
  npi: z.string().trim().regex(/^[0-9]{10}$/).optional().or(z.literal("")),
  test_only: z.literal(true).optional(),
}).refine(d => d.source !== "pilot" || (d.test_only === true && !!d.specialty && !!d.practice_location), { message: "pilot" });
const Verify = z.object({ action: z.enum(["verify", "end"]), token: z.string().regex(/^[a-f0-9]{48}$/), device: z.string().regex(/^[a-f0-9]{32}$/), path: z.string().max(200).optional(), nda: z.literal(true).optional() });
const Demo = z.object({ action: z.enum(['demo', 'demo_audio']), token: z.string().regex(/^[a-f0-9]{48}$/), device: z.string().regex(/^[a-f0-9]{32}$/) }).strict();
const SigninCode = z.object({ action: z.enum(["code_send", "code_verify"]), token: z.string().regex(/^[a-f0-9]{48}$/), device: z.string().regex(/^[a-f0-9]{32}$/), code: z.string().max(12).optional() }).strict();
const WINDOW_DAYS = 7;
const StaffInvite = z.object({ action: z.literal('staff_invite'), clinic_id: z.string().uuid(), email: z.string().trim().email().max(255), full_name: z.string().trim().min(2).max(120), role: z.enum(INVITE_ROLES) }).strict();
const StaffInviteResend = z.object({ action: z.literal('staff_invite_resend'), invite_id: z.string().uuid() }).strict();
const TeamAlert = z.object({ action: z.literal('team_alert'), message_id: z.string().uuid() }).strict();
const AdminDecision = z.object({ action: z.literal('admin_decision'), request_id: z.string().uuid(), decision: z.enum(['approve', 'deny', 'revoke', 'reopen', 'extend']), expected_status: z.enum(['pending', 'approved', 'expired']), confirmed: z.literal(true), pilot_30_days: z.literal(true).optional() }).strict();
const EmailDecision = z.object({ action: z.enum(['email_preview', 'email_decide']), id: z.string().regex(/^[0-9a-f-]{36}$/), t: z.string().regex(/^[a-f0-9]{48}$/), d: z.enum(['approve', 'deny', 'revoke']) }).strict();

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const ua = (req.headers.get("user-agent") ?? "").slice(0, 300);

  // Saves one email decision for a request already matched by its secret decision token.
  // Every write is conditional on the current status, so repeated taps cannot double-apply.
  type R = Record<string, any>;
  const decideFromEmail = async (r: R, id: string, t: string, d: string): Promise<{ ok: boolean; title: string; message: string; html?: string }> => {
    if (d === "revoke") {
      if (r.status === "revoked") return { ok: false, title: "Already revoked", message: `${r.full_name} is already locked out.` };
      const { data: saved, error } = await db.from("hc_access_requests").update({ status: "revoked", access_token: null, revoked_at: new Date().toISOString() }).eq("id", id).eq('decision_token', t).eq('status', r.status).select('id,status,access_token').maybeSingle();
      if (error || !saved || saved.status !== 'revoked' || saved.access_token !== null) return { ok: false, title: 'Revocation not saved', message: 'No successful revocation could be confirmed. Please try again.' };
      return { ok: true, title: "Access revoked", message: `${r.full_name} (${r.work_email}) is locked out. An open preview locks at its next access check, normally within 15 seconds.` };
    }
    if (r.status !== "pending") return { ok: false, title: "Already decided", message: `This request was already ${r.status}.` };
    if (d === "deny") {
      const { data: saved, error } = await db.from("hc_access_requests").update({ status: "denied", decided_at: new Date().toISOString() }).eq("id", id).eq("status", "pending").select('id,status').maybeSingle();
      if (error || saved?.status !== 'denied') return { ok: false, title: 'Denial not saved', message: 'No successful denial could be confirmed. Please try again.' };
      return { ok: true, title: "Request denied", message: `${r.full_name} will not receive access.` };
    }
    const access = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("");
    const expires = new Date(Date.now() + WINDOW_DAYS * 86400000);
    const { data: approved, error: approvalError } = await db.from("hc_access_requests").update({ status: "approved", access_token: access, decided_at: new Date().toISOString(), expires_at: expires.toISOString(), device_id: null, first_entered_at: null, viewing_expires_at: null }).eq("id", id).eq("status", "pending").select("id").maybeSingle();
    if (approvalError || !approved) return { ok: false, title: 'Approval not saved', message: 'Your approval could not be saved. Please try again.' };
    let accepted = false;
    try { accepted = await sendClinicalApproval(message => resend.emails.send(message), r as never, access, expires); } catch { accepted = false; }
    return {
      ok: true, title: "Access approved",
      message: `${r.full_name} can now open one ${viewingMinutes(r)}-minute viewing. ${accepted ? 'Their invitation email was accepted for sending.' : 'Sending their invitation could not be confirmed — resend from the Admin Dashboard.'}`,
      html: approvedContent(r.full_name, r.work_email, expires, `${FN_URL}?id=${id}&t=${t}&d=revoke`, accepted, viewingMinutes(r)),
    };
  };
  const SITE_DECISION = 'https://1325.ai/email-decision';

  // GET is read-only: email links open a confirmation screen on 1325.ai (works on phones); nothing changes until the button is tapped.
  if (req.method === 'GET' || (req.method === 'POST' && (req.headers.get('content-type') ?? '').includes('application/x-www-form-urlencoded'))) {
    const u = new URL(req.url);
    const id = u.searchParams.get("id") ?? "", t = u.searchParams.get("t") ?? "", d = u.searchParams.get("d");
    if (!/^[0-9a-f-]{36}$/.test(id) || !/^[a-f0-9]{48}$/.test(t) || (d !== "approve" && d !== "deny" && d !== "revoke")) return page("Invalid link", "This link is not valid.");
    if (req.method === 'GET') {
      return new Response(null, { status: 302, headers: { ...cors, Location: `${SITE_DECISION}?k=clinical&id=${id}&d=${d}&t=${t}`, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
    }
    const { data: r } = await db.from("hc_access_requests").select("*").eq("id", id).eq("decision_token", t).maybeSingle();
    if (!r) return page("Invalid link", "This request was not found.");
    const form = await req.formData();
    if (!validDecisionSubmission(req, String(form.get('nonce') ?? ''))) return page('Confirmation required', 'Reopen your email decision link and confirm the action there. No access change was made.');
    const result = await decideFromEmail(r, id, t, d);
    const response = page(result.title, result.html ?? `<p>${esc(result.message)}</p>`);
    if (result.ok) response.headers.set('Set-Cookie', `${decisionCookieName(id, d)}=; HttpOnly; Secure; SameSite=Strict; Max-Age=0; Path=/functions/v1/health-access`);
    response.headers.set('Cache-Control', 'no-store');
    return response;
  }

  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  let body: unknown;
  try { body = await req.json(); } catch { return json({ error: "Invalid request" }, 400); }

  // Phone-friendly email decisions: the 1325.ai confirmation screen posts the secret link token back after a deliberate tap.
  const em = EmailDecision.safeParse(body);
  if (em.success) {
    const { id, t, d } = em.data;
    const { data: r } = await db.from("hc_access_requests").select("*").eq("id", id).eq("decision_token", t).maybeSingle();
    if (!r) return json({ error: 'This link is not valid.' }, 404);
    if (em.data.action === 'email_preview') {
      const open = d === 'revoke' ? r.status !== 'revoked' && r.status !== 'denied' : r.status === 'pending';
      return json({ ok: true, title: '1325 Clinical EMR / EHR preview request', name: r.full_name, details: [r.organization, r.role, r.work_email], status: r.status, open });
    }
    const result = await decideFromEmail(r, id, t, d);
    return json({ ok: result.ok, title: result.title, message: result.message }, result.ok ? 200 : 409);
  }

  if ((body as { action?: string } | null)?.action === 'admin_decision') {
    if (!validateCsrf(req).valid) return json({ error: 'Reload this page before confirming your decision.' }, 403);
    const parsed = AdminDecision.safeParse(body);
    if (!parsed.success) return json({ error: 'A valid request and confirmed decision are required.' }, 400);
    try {
      const result = await administerDecision(parsed.data, {
        authorize: async () => {
          const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
          if (!jwt) return false;
          const { data, error } = await db.auth.getUser(jwt);
          if (error || !data.user) return false;
          const role = await db.rpc('has_role', { _user_id: data.user.id, _role: 'admin' });
          return !role.error && role.data === true;
        },
        read: async id => {
          const { data, error } = await db.from('hc_access_requests').select('id,status,revoked_at,full_name,work_email,viewing_duration_minutes,request_source,first_entered_at,viewing_expires_at').eq('id', id).maybeSingle();
          if (error) throw error;
          return data;
        },
        save: async (id, expected, changes) => {
          const { data, error } = await db.from('hc_access_requests').update(changes).eq('id', id).eq('status', expected).is('revoked_at', null).select('id,status').maybeSingle();
          return !error && data?.status === changes.status;
        },
        sendApproval: (r, access, expires) => sendClinicalApproval(message => resend.emails.send(message), r, access, expires),
      });
      return json(result.body, result.status);
    } catch { return json({ error: 'Could not confirm the decision. Refresh to check its status before retrying.' }, 500); }
  }

  // Admins (verified server-side via user_roles) always have access
  if ((body as { action?: string })?.action === "admin") {
    const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!jwt) return json({ ok: false });
    const { data: u } = await db.auth.getUser(jwt);
    if (!u?.user) return json({ ok: false });
    const { data: isAdmin } = await db.rpc("has_role", { _user_id: u.user.id, _role: "admin" });
    if (!isAdmin) return json({ ok: false });
    return json({ ok: true, admin: true, name: typeof u.user.user_metadata?.full_name === "string" ? u.user.user_metadata.full_name : "Administrator", email: u.user.email ?? "" });
  }

  // Emailed sign-in codes: only for the email of the caller's currently valid approved viewing.
  const sc = SigninCode.safeParse(body);
  if (sc.success) {
    const { data: grant, error: grantError } = await db.rpc("hc_verify_preview_access", { p_token: sc.data.token, p_device: sc.data.device, p_end: false });
    if (grantError || !grant) return json({ ok: false, reason: 'unavailable' }, 503);
    if (!grant.ok || !grant.request_id || typeof grant.email !== 'string') return json({ ok: false, reason: 'not_approved' }, 403);
    const email = grant.email.trim().toLowerCase();
    const requestId = grant.request_id as string;
    const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? '';
    if (sc.data.action === 'code_send') {
      const { data: recent } = await db.from('hc_signin_codes').select('created_at').eq('request_id', requestId).order('created_at', { ascending: false }).limit(MAX_SENDS_PER_HOUR);
      const allowed = sendAllowed((recent ?? []).map((r) => new Date(r.created_at)), new Date());
      if (!allowed.ok) return json({ ok: false, reason: allowed.reason }, 429);
      const code = newSigninCode();
      const { error: saveError } = await db.from('hc_signin_codes').insert({ request_id: requestId, email, code_hash: await hashSigninCode(secret, requestId, code), expires_at: new Date(Date.now() + CODE_MINUTES * 60000).toISOString() });
      if (saveError) return json({ ok: false, reason: 'unavailable' }, 503);
      const content = signinCodeEmail(typeof grant.name === 'string' ? grant.name : 'there', code);
      let accepted = false;
      try { accepted = emailWasAccepted(await resend.emails.send({ ...clinicalEmailRouting(email), ...content })); } catch { accepted = false; }
      return json({ ok: accepted, reason: accepted ? undefined : 'not_sent', email }, accepted ? 200 : 502);
    }
    if (!isSigninCode(sc.data.code)) return json({ ok: false, reason: 'wrong' }, 400);
    const { data: row } = await db.from('hc_signin_codes').select('id,code_hash,expires_at,attempts,consumed_at').eq('request_id', requestId).order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (!row || row.consumed_at || Date.parse(row.expires_at) <= Date.now()) return json({ ok: false, reason: 'expired' }, 400);
    if (row.attempts >= MAX_ATTEMPTS) return json({ ok: false, reason: 'locked' }, 429);
    if (!sameHash(row.code_hash, await hashSigninCode(secret, requestId, sc.data.code))) {
      await db.from('hc_signin_codes').update({ attempts: row.attempts + 1 }).eq('id', row.id).eq('attempts', row.attempts);
      return json({ ok: false, reason: row.attempts + 1 >= MAX_ATTEMPTS ? 'locked' : 'wrong', tries_left: Math.max(0, MAX_ATTEMPTS - row.attempts - 1) }, 400);
    }
    const { data: used } = await db.from('hc_signin_codes').update({ consumed_at: new Date().toISOString() }).eq('id', row.id).is('consumed_at', null).lt('attempts', MAX_ATTEMPTS).select('id').maybeSingle();
    if (!used) return json({ ok: false, reason: 'expired' }, 400);
    // Approved guests without an account get one for their approved email only.
    await db.auth.admin.createUser({ email, email_confirm: true }).catch(() => null);
    const { data: link, error: linkError } = await db.auth.admin.generateLink({ type: 'magiclink', email });
    const tokenHash = link?.properties?.hashed_token;
    if (linkError || !tokenHash) return json({ ok: false, reason: 'unavailable' }, 503);
    return json({ ok: true, token_hash: tokenHash, email });
  }

  // Fictional investor-demo fixtures are not shipped in the public browser bundle.
  const demoAction = (body as { action?: string } | null)?.action;
  if (demoAction === 'demo' || demoAction === 'demo_audio') {
    const demoPayload = () => demoAction === 'demo_audio'
      ? { ok: true, audio: CALL_AUDIO }
      : { ok: true, patients: DEMO_PATIENTS, appointments: DEMO_APPOINTMENTS, cases: DEMO_CASES, visits: SAMPLE_VISITS, fixtures: CLINICAL_PREVIEW_FIXTURES };
    const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (jwt) {
      const { data: u } = await db.auth.getUser(jwt);
      if (u?.user) {
        const { data: isAdmin } = await db.rpc('has_role', { _user_id: u.user.id, _role: 'admin' });
        if (isAdmin) {
          const response = json(demoPayload());
          response.headers.set('Cache-Control', 'no-store');
          return response;
        }
      }
    }
    const demo = Demo.safeParse(body);
    if (!demo.success) return json({ ok: false, reason: 'not_approved' }, 403);
    const { data: grant, error } = await db.rpc('hc_verify_preview_access', { p_token: demo.data.token, p_device: demo.data.device, p_end: false });
    if (error || !grant) return json({ ok: false, reason: 'unavailable' }, 503);
    if (!grant.ok) return json(grant, 403);
    const response = json(demoPayload());
    response.headers.set('Cache-Control', 'no-store');
    return response;
  }

  const v = Verify.safeParse(body);
  if (v.success) {
    if (v.data.action === 'verify' && v.data.nda === true) {
      const { error } = await db.from('hc_access_requests').update({ nda_accepted_at: new Date().toISOString() })
        .eq('access_token', v.data.token).eq('status', 'approved').is('revoked_at', null).is('nda_accepted_at', null)
        .or(`device_id.is.null,device_id.eq.${v.data.device}`);
      if (error) return json({ ok: false, reason: 'unavailable' }, 503);
    }
    const { data: grant, error } = await db.rpc("hc_verify_preview_access", {
      p_token: v.data.token, p_device: v.data.device, p_end: v.data.action === "end",
    });
    if (error || !grant) return json({ ok: false, reason: "unavailable" }, 503);
    if (grant.ok && grant.request_id) {
      // Heartbeats validate access without producing a new visit-log entry.
      if (v.data.path) await db.from("hc_access_views").insert({ request_id: grant.request_id, path: v.data.path, user_agent: ua });
      const { request_id, ...visible } = grant;
      return json(visible);
    }
    return json(grant);
  }

  // ---------- Doctor-sent staff invites and team message alerts (signed-in clinic members only) ----------
  const si = StaffInvite.safeParse(body), sr = StaffInviteResend.safeParse(body), ta = TeamAlert.safeParse(body);
  if (si.success || sr.success || ta.success) {
    const auth = req.headers.get('authorization') ?? '';
    if (!/^Bearer\s+\S+/i.test(auth)) return json({ ok: false, reason: 'sign_in' }, 401);
    // The caller client forwards the viewer's approval proof so clinic ownership checks pass for approved guests.
    const caller = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_ANON_KEY') ?? '', { global: { headers: { Authorization: auth, 'x-hc-preview-token': req.headers.get('x-hc-preview-token') ?? '', 'x-hc-preview-device': req.headers.get('x-hc-preview-device') ?? '' } }, auth: { persistSession: false } });
    const { data: who, error: whoError } = await caller.auth.getUser();
    if (whoError || !who?.user) return json({ ok: false, reason: 'sign_in' }, 401);
    if (!await authorizeClinicalPreview(db, req, who.user)) return json({ ok: false, reason: 'viewing' }, 403);
    const inviterName = (typeof who.user.user_metadata?.full_name === 'string' && who.user.user_metadata.full_name.trim()) || who.user.email || 'Your doctor';
    const since = new Date(Date.now() - 86400000).toISOString();

    // Files one access request to Thomas for the invited person and links it to the invite.
    const fileRequest = async (invite: { id: string; email: string; full_name: string; role: string }, clinicName: string) => {
      const { count } = await db.from('hc_access_requests').select('id', { count: 'exact', head: true }).eq('work_email', invite.email).gte('created_at', since);
      if (overDailyLimit(invite.email, count ?? 0)) return { ok: false as const, reason: 'person_limit' };
      const { data: r, error } = await db.from('hc_access_requests').insert({
        full_name: invite.full_name, organization: clinicName, role: INVITE_ROLE_LABELS[invite.role] ?? invite.role, work_email: invite.email,
        phone: null, user_agent: ua, request_source: 'staff_invite', test_only_attested_at: new Date().toISOString(), nda_accepted_at: null,
      }).select('id, decision_token').single();
      if (error || !r) return { ok: false as const, reason: 'not_saved' };
      const { error: linkError } = await db.from('hc_team_invites').update({ access_request_id: r.id }).eq('id', invite.id).eq('status', 'requested');
      if (linkError) return { ok: false as const, reason: 'not_saved' };
      const link = (d: string) => `${FN_URL}?id=${r.id}&t=${r.decision_token}&d=${d}`;
      const content = accessRequestEmail({ full_name: invite.full_name, organization: clinicName, role: INVITE_ROLE_LABELS[invite.role] ?? invite.role, work_email: invite.email, phone: 'Not provided', source: 'staff_invite', invited_by: `${inviterName} (${who.user.email ?? ''})` }, { approve: link('approve'), deny: link('deny'), revoke: link('revoke') });
      const notified = await requestNotification(() => resend.emails.send({ ...clinicalEmailRouting(), subject: `STAFF INVITE — ${invite.full_name} invited by ${inviterName} — ${clinicName}`, ...content }));
      return { ok: true as const, notified };
    };
    const emailInvitee = async (invite: { id: string; email: string; full_name: string; role: string }, clinicName: string, approved: boolean) => {
      let accepted = false;
      try { accepted = emailWasAccepted(await resend.emails.send({ ...clinicalEmailRouting(invite.email), ...staffInviteEmail({ full_name: invite.full_name, inviter: inviterName, clinic: clinicName, role: invite.role, approved }) })); } catch { accepted = false; }
      await db.from('hc_team_invites').update({ last_emailed_at: new Date().toISOString() }).eq('id', invite.id);
      return accepted;
    };

    if (si.success) {
      const { data: made, error } = await caller.rpc('hc_create_team_invite', { _clinic: si.data.clinic_id, _email: si.data.email, _name: si.data.full_name, _role: si.data.role });
      if (error || !made) return json({ ok: false, reason: 'not_owner', error: error?.message ?? 'Only the clinic owner can invite team members.' }, 403);
      if (made.result !== 'created') return json({ ok: false, reason: made.result }, made.result === 'limit' ? 429 : 409);
      const invite = { id: made.invite_id as string, email: si.data.email.toLowerCase(), full_name: si.data.full_name, role: si.data.role };
      const filed = await fileRequest(invite, made.clinic_name ?? 'your clinic');
      if (!filed.ok) {
        await db.from('hc_team_invites').update({ status: 'cancelled' }).eq('id', invite.id).eq('status', 'requested');
        return json({ ok: false, reason: filed.reason }, filed.reason === 'person_limit' ? 429 : 500);
      }
      // The invitee is not emailed yet: the address the caller typed only receives
      // mail after 1325 approves the request (the approval email goes to it then).
      return json({ ok: true, invite_id: invite.id, notification_accepted: filed.notified, invitee_email_accepted: false, awaiting_approval: true });
    }

    if (sr.success) {
      // Owner-only read through the caller's own access rules.
      const { data: invite } = await caller.from('hc_team_invites').select('id,clinic_id,email,full_name,role,status,access_request_id,last_emailed_at').eq('id', sr.data.invite_id).maybeSingle();
      if (!invite) return json({ ok: false, reason: 'not_owner' }, 403);
      if (invite.status !== 'requested') return json({ ok: false, reason: 'closed' }, 409);
      if (!resendAllowed(invite.last_emailed_at, new Date())) return json({ ok: false, reason: 'too_soon' }, 429);
      const { data: clinic } = await db.from('hc_clinics').select('name').eq('id', invite.clinic_id).maybeSingle();
      const clinicName = clinic?.name ?? 'your clinic';
      const { data: request } = invite.access_request_id ? await db.from('hc_access_requests').select('status').eq('id', invite.access_request_id).maybeSingle() : { data: null };
      let approved = request?.status === 'approved';
      let refiled = false;
      if (!request || NEEDS_NEW_REQUEST.has(request.status)) {
        const filed = await fileRequest(invite, clinicName);
        if (!filed.ok) return json({ ok: false, reason: filed.reason }, filed.reason === 'person_limit' ? 429 : 500);
        refiled = true; approved = false;
      }
      // Only an address 1325 has already approved can be emailed directly.
      const inviteeEmailed = approved ? await emailInvitee(invite, clinicName, true) : false;
      return json({ ok: true, refiled, approved, invitee_email_accepted: inviteeEmailed });
    }

    if (ta.success) {
      const { data: m } = await db.from('hc_team_messages').select('id,clinic_id,sender_id,recipient_id,created_at,alerted_at').eq('id', ta.data.message_id).maybeSingle();
      if (!m || m.sender_id !== who.user.id) return json({ ok: false, reason: 'not_sender' }, 403);
      if (m.alerted_at || Date.now() - Date.parse(m.created_at) > ALERT_FRESH_MINUTES * 60000) return json({ ok: true, sent: 0 });
      const { data: claimed } = await db.from('hc_team_messages').update({ alerted_at: new Date().toISOString() }).eq('id', m.id).is('alerted_at', null).select('id').maybeSingle();
      if (!claimed) return json({ ok: true, sent: 0 });
      let q = db.from('hc_members').select('user_id,email').eq('clinic_id', m.clinic_id).neq('user_id', who.user.id).limit(ALERT_MAX_RECIPIENTS);
      if (m.recipient_id) q = q.eq('user_id', m.recipient_id);
      const [{ data: people }, { data: clinic }] = await Promise.all([q, db.from('hc_clinics').select('name').eq('id', m.clinic_id).maybeSingle()]);
      const content = teamAlertEmail(clinic?.name ?? 'your clinic');
      let sent = 0;
      for (const person of people ?? []) {
        if (!person.email) continue;
        const { data: log } = await db.from('hc_team_alert_log').select('last_sent_at').eq('user_id', person.user_id).maybeSingle();
        if (!alertDue(log?.last_sent_at, new Date())) continue;
        await db.from('hc_team_alert_log').upsert({ user_id: person.user_id, last_sent_at: new Date().toISOString() });
        try { if (emailWasAccepted(await resend.emails.send({ ...clinicalEmailRouting(person.email), ...content }))) sent++; } catch { /* alert is best effort; the message itself is saved */ }
      }
      return json({ ok: true, sent });
    }
  }

  const p = Request.safeParse(body);
  if (!p.success) return json({ error: "Please fill every required field and accept the confidentiality terms." }, 400);
  const email = p.data.work_email.toLowerCase();
  const since = new Date(Date.now() - 86400000).toISOString();
  const { count } = await db.from("hc_access_requests").select("id", { count: "exact", head: true }).eq("work_email", email).gte("created_at", since);
  if (overDailyLimit(email, count ?? 0)) return json({ error: "Too many requests. Please try again tomorrow." }, 429);

  const { data: r, error } = await db.from("hc_access_requests").insert({
    full_name: p.data.full_name, organization: p.data.organization, role: p.data.role,
    work_email: email, phone: p.data.phone || null, user_agent: ua,
    ...(p.data.source === "pilot" ? { request_source: "pilot", specialty: p.data.specialty, practice_location: p.data.practice_location, npi: p.data.npi || null, test_only_attested_at: new Date().toISOString() } : {}),
  }).select("id, decision_token").single();
  if (error || !r) return json({ error: "Could not save your request." }, 500);

  const link = (d: string) => `${FN_URL}?id=${r.id}&t=${r.decision_token}&d=${d}`;
  const requestEmail = accessRequestEmail({ ...p.data, work_email: email }, {
    approve: link('approve'), deny: link('deny'), revoke: link('revoke'),
  });
  const notificationAccepted = await requestNotification(() => resend.emails.send({
    ...clinicalEmailRouting(),
    subject: `${p.data.source === "pilot" ? "PILOT DOCTOR — " : ""}New 1325 Clinical EMR / EHR access request: ${p.data.full_name} — ${p.data.organization}`,
    ...requestEmail,
  }));
  return json({ ok: true, notification_accepted: notificationAccepted });
});
