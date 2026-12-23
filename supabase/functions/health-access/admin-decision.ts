import { PILOT_ACCESS_MINUTES, isPilotAccess, mayReceivePilotAccess } from './viewing-duration.ts';
export type Decision = 'approve' | 'deny' | 'revoke' | 'reopen' | 'extend';
export type DecisionRequest = { id: string; status: string; revoked_at: string | null; full_name: string; work_email: string; viewing_duration_minutes?: number; request_source?: string | null; first_entered_at?: string | null; viewing_expires_at?: string | null };
export type DecisionInput = { request_id: string; decision: Decision; expected_status: string; confirmed: true; pilot_30_days?: boolean };
export type DecisionDependencies = {
  authorize: () => Promise<boolean>;
  read: (id: string) => Promise<DecisionRequest | null>;
  save: (id: string, expected: string, changes: Record<string, unknown>) => Promise<boolean>;
  sendApproval: (r: DecisionRequest, access: string, expires: Date) => Promise<boolean>;
};
export function allowedDecision(status: string, decision: Decision): boolean {
  if (decision === 'revoke') return status === 'approved';
  if (decision === 'extend') return status === 'approved';
  if (decision === 'reopen') return status === 'expired' || status === 'approved';
  return status === 'pending';
}
export async function administerDecision(input: DecisionInput, deps: DecisionDependencies) {
  if (!await deps.authorize()) return { status: 403, body: { error: 'Administrator sign-in required.' } };
  const r = await deps.read(input.request_id);
  if (!r) return { status: 404, body: { error: 'Request not found.' } };
  if (r.status !== input.expected_status || r.revoked_at || !allowedDecision(r.status, input.decision)) return { status: 409, body: { error: 'This request has changed. Refresh before deciding again.' } };
  // Thirty days is an owner choice at approval time, and only for a Pilot Doctor request.
  if (input.pilot_30_days && ((input.decision !== 'approve' && input.decision !== 'reopen') || !mayReceivePilotAccess(r))) return { status: 409, body: { error: 'Thirty-day access is only for Pilot Doctor requests.' } };
  const stamp = new Date().toISOString();
  // A 30-day pilot doctor may be sent a fresh link at any time (for example after changing device).
  if (input.decision === 'reopen' && r.status === 'approved' && !isPilotAccess(r)) {
    const end = r.viewing_expires_at ? Date.parse(r.viewing_expires_at) : NaN;
    if (!r.first_entered_at || !Number.isFinite(end) || end > Date.now()) return { status: 409, body: { error: 'Only a finished visit can receive a new viewing. Refresh before deciding again.' } };
  }
  if (input.decision === 'extend') {
    if (isPilotAccess(r)) return { status: 409, body: { error: 'This doctor already has 30-day access. Refresh before deciding again.' } };
    const end = r.viewing_expires_at ? Date.parse(r.viewing_expires_at) : NaN;
    if (!r.first_entered_at || !Number.isFinite(end) || end <= Date.now()) return { status: 409, body: { error: 'This visitor is not viewing right now. Refresh before deciding again.' } };
    // Resets the open session to a full twenty minutes on the same link and device.
    const until = new Date(Date.now() + 20 * 60000).toISOString();
    if (!await deps.save(r.id, r.status, { status: 'approved', viewing_expires_at: until })) return { status: 409, body: { error: 'Decision not confirmed. Refresh and check before retrying.' } };
    return { status: 200, body: { ok: true, decision: 'extend', email_accepted: null, viewing_expires_at: until } };
  }
  const expires = new Date(Date.now() + 7 * 86400000);
  const access = input.decision === 'approve' || input.decision === 'reopen' ? Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, '0')).join('') : null;
  const changes = access
    ? { status: 'approved', access_token: access, decided_at: stamp, expires_at: expires.toISOString(), device_id: null, first_entered_at: null, viewing_expires_at: null, ...(input.pilot_30_days ? { viewing_duration_minutes: PILOT_ACCESS_MINUTES } : {}) }
    : input.decision === 'deny' ? { status: 'denied', decided_at: stamp, access_token: null }
    : { status: 'revoked', access_token: null, revoked_at: stamp };
  if (!await deps.save(r.id, r.status, changes)) return { status: 409, body: { error: 'Decision not confirmed. Refresh and check before retrying.' } };
  let emailAccepted: boolean | null = null;
  if (access) { try { emailAccepted = await deps.sendApproval(input.pilot_30_days ? { ...r, viewing_duration_minutes: PILOT_ACCESS_MINUTES } : r, access, expires); } catch { emailAccepted = false; } }
  return { status: 200, body: { ok: true, decision: input.decision, email_accepted: emailAccepted } };
}