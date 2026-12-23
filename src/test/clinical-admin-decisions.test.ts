import { describe, expect, it, vi } from 'vitest';
import { administerDecision, allowedDecision, type DecisionDependencies, type DecisionInput } from '../../supabase/functions/health-access/admin-decision';
const input: DecisionInput = { request_id: 'fictional', decision: 'approve', expected_status: 'pending', confirmed: true };
const deps = (): DecisionDependencies => ({ authorize: vi.fn(async () => true), read: vi.fn(async () => ({ id: 'fictional', status: 'pending', revoked_at: null, full_name: 'Test', work_email: 'test@example.invalid' })), save: vi.fn(async () => true), sendApproval: vi.fn(async () => true) });
describe('Clinical administrator decisions', () => {
  it('rejects unauthorized decisions before reading or saving', async () => {
    const d = deps(); d.authorize = async () => false;
    expect((await administerDecision(input, d)).status).toBe(403);
    expect(d.read).not.toHaveBeenCalled(); expect(d.save).not.toHaveBeenCalled();
  });
  it('approves pending requests and emails only after a saved decision', async () => {
    const d = deps(); const r = await administerDecision(input, d);
    expect(r.body).toEqual({ ok: true, decision: 'approve', email_accepted: true });
    expect(d.save).toHaveBeenCalledWith('fictional', 'pending', expect.objectContaining({ status: 'approved', device_id: null, first_entered_at: null, viewing_expires_at: null }));
    expect(d.sendApproval).toHaveBeenCalledOnce();
    expect(JSON.stringify(r.body)).not.toContain('access_token');
  });
  it('does not email when a competing decision wins', async () => {
    const d = deps(); d.save = async () => false;
    expect((await administerDecision(input, d)).status).toBe(409);
    expect(d.sendApproval).not.toHaveBeenCalled();
  });
  it('never resets an already-approved visit', async () => {
    const d = deps(); d.read = async () => ({ id: 'fictional', status: 'approved', revoked_at: null, full_name: 'Test', work_email: 'test@example.invalid' });
    expect((await administerDecision(input, d)).status).toBe(409); expect(d.save).not.toHaveBeenCalled();
  });
  it('denies without sending an invitation', async () => {
    const d = deps(); expect((await administerDecision({ ...input, decision: 'deny' }, d)).status).toBe(200);
    expect(d.save).toHaveBeenCalledWith('fictional', 'pending', expect.objectContaining({ status: 'denied', access_token: null })); expect(d.sendApproval).not.toHaveBeenCalled();
  });
  it('revokes approved access without changing its original deadlines', async () => {
    const d = deps(); d.read = async () => ({ id: 'fictional', status: 'approved', revoked_at: null, full_name: 'Test', work_email: 'test@example.invalid' });
    await administerDecision({ ...input, decision: 'revoke', expected_status: 'approved' }, d);
    expect(d.save).toHaveBeenCalledWith('fictional', 'approved', { status: 'revoked', access_token: null, revoked_at: expect.any(String) }); expect(d.sendApproval).not.toHaveBeenCalled();
  });
  it('reports a saved approval separately from failed email sending', async () => {
    const d = deps(); d.sendApproval = async () => { throw new Error('provider'); };
    expect((await administerDecision(input, d)).body).toEqual({ ok: true, decision: 'approve', email_accepted: false });
  });
  it('offers decisions only for eligible statuses', () => {
    expect(allowedDecision('pending', 'approve')).toBe(true); expect(allowedDecision('pending', 'deny')).toBe(true);
    expect(allowedDecision('approved', 'revoke')).toBe(true); expect(allowedDecision('revoked', 'approve')).toBe(false); expect(allowedDecision('denied', 'revoke')).toBe(false);
  });
});
import { allowedDecision as allowedReopen } from '../../supabase/functions/health-access/admin-decision';
describe('20 more minutes', () => {
  it('only re-opens finished (expired) visits', () => {
    expect(allowedReopen('expired', 'reopen')).toBe(true);
    expect(allowedReopen('approved', 'reopen')).toBe(true); // Server checks the elapsed deadline below.
    expect(allowedReopen('denied', 'reopen')).toBe(false);
    expect(allowedReopen('revoked', 'reopen')).toBe(false);
  });
});

describe('add 20 minutes during a visit', () => {
  it('only applies to approved visitors who are viewing now, resetting to twenty minutes', async () => {
    const { administerDecision, allowedDecision } = await import('../../supabase/functions/health-access/admin-decision');
    expect(allowedDecision('approved', 'extend')).toBe(true);
    expect(allowedDecision('expired', 'extend')).toBe(false);
    let saved: Record<string, unknown> = {};
    const base = { id: 'r', status: 'approved', revoked_at: null, full_name: 'A', work_email: 'a@x.com', first_entered_at: new Date().toISOString() };
    const deps = (row: object) => ({ authorize: async () => true, read: async () => row as never, save: async (_i: string, _e: string, c: Record<string, unknown>) => { saved = c; return true; }, sendApproval: async () => true });
    const input = { request_id: 'r', decision: 'extend' as const, expected_status: 'approved', confirmed: true as const };
    const ok = await administerDecision(input, deps({ ...base, viewing_expires_at: new Date(Date.now() + 60000).toISOString() }));
    expect(ok.status).toBe(200);
    const left = Date.parse(saved.viewing_expires_at as string) - Date.now();
    expect(left).toBeGreaterThan(19.9 * 60000); expect(left).toBeLessThanOrEqual(20 * 60000);
    expect((await administerDecision(input, deps({ ...base, viewing_expires_at: new Date(Date.now() - 1000).toISOString() }))).status).toBe(409);
  });
});

describe('30-day international pilot access', () => {
  const row = { id: 'fictional', status: 'pending', revoked_at: null, full_name: 'Test', work_email: 'test@example.invalid' };
  const make = (r: object) => { const d = deps(); d.read = vi.fn(async () => r as never); return d; };
  const pilotInput: DecisionInput = { ...input, pilot_30_days: true };
  it('gives 30 days only when the owner chooses it for a Pilot Doctor request', async () => {
    const d = make({ ...row, request_source: 'pilot' });
    expect((await administerDecision(pilotInput, d)).status).toBe(200);
    expect(d.save).toHaveBeenCalledWith('fictional', 'pending', expect.objectContaining({ status: 'approved', viewing_duration_minutes: 30 * 24 * 60, device_id: null, first_entered_at: null }));
    expect(d.sendApproval).toHaveBeenCalledWith(expect.objectContaining({ viewing_duration_minutes: 43200 }), expect.any(String), expect.any(Date));
  });
  it('refuses 30 days for ordinary visitors and staff invites', async () => {
    for (const request_source of ['general', 'staff_invite', undefined]) {
      const d = make({ ...row, request_source });
      expect((await administerDecision(pilotInput, d)).status).toBe(409);
      expect(d.save).not.toHaveBeenCalled();
    }
  });
  it('keeps the ordinary approval at its existing length', async () => {
    const d = make({ ...row, request_source: 'pilot' });
    await administerDecision(input, d);
    expect((d.save as ReturnType<typeof vi.fn>).mock.calls[0][2]).not.toHaveProperty('viewing_duration_minutes');
  });
  it('still revokes a 30-day doctor immediately and never shortens them with "add 20 minutes"', async () => {
    const active = { ...row, status: 'approved', request_source: 'pilot', viewing_duration_minutes: 43200, first_entered_at: new Date().toISOString(), viewing_expires_at: new Date(Date.now() + 86400000).toISOString() };
    const d = make(active);
    expect((await administerDecision({ ...input, decision: 'extend', expected_status: 'approved' }, d)).status).toBe(409);
    expect(d.save).not.toHaveBeenCalled();
    await administerDecision({ ...input, decision: 'revoke', expected_status: 'approved' }, d);
    expect(d.save).toHaveBeenCalledWith('fictional', 'approved', { status: 'revoked', access_token: null, revoked_at: expect.any(String) });
  });
  it('a fresh link for an active 30-day doctor unbinds the old device and link', async () => {
    const active = { ...row, status: 'approved', request_source: 'pilot', viewing_duration_minutes: 43200, first_entered_at: new Date().toISOString(), viewing_expires_at: new Date(Date.now() + 86400000).toISOString() };
    const d = make(active);
    expect((await administerDecision({ ...input, decision: 'reopen', expected_status: 'approved' }, d)).status).toBe(200);
    expect(d.save).toHaveBeenCalledWith('fictional', 'approved', expect.objectContaining({ device_id: null, access_token: expect.any(String) }));
  });
});
