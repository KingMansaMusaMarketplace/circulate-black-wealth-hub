import { createClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';

// These checks use a fresh anonymous client, never an editor/clinic session.
// Anonymous callers must be refused before any mutation can run.
const client = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
const id = '00000000-0000-0000-0000-000000000000';

describe('deployed fictional-pilot access boundaries', () => {
  it.each(['hc_pilot_work_items', 'hc_pilot_booking_slots', 'hc_pilot_waitlist', 'hc_pilot_checkins'])('denies anonymous reads of %s', async (table) => {
    const { data, error } = await client.from(table).select('id').limit(1);
    expect(data).toBeNull();
    expect(error?.code).toBe('42501');
  });
  it.each([
    ['hc_pilot_work_queue', { _clinic: id }],
    ['hc_pilot_staff_slots', { _clinic: id }],
    ['hc_pilot_assign_work', { _clinic: id, _patient: id, _kind: 'followup', _source: null, _assignee: null, _due: null, _label: 'Arrange follow-up appointment' }],
    ['hc_pilot_publish_slot', { _clinic: id, _provider: id, _start: '2026-12-10T15:00:00Z', _duration: 20, _type: 'follow_up' }],
    ['hc_pilot_withdraw_slot', { _slot: id }],
    ['hc_pilot_portal_slots', { _patient: id }],
    ['hc_pilot_portal_providers', { _patient: id }],
    ['hc_pilot_waitlist_action', { _patient: id, _action: 'join' }],
    ['hc_pilot_book_slot', { _patient: id, _slot: id }],
    ['hc_pilot_move_slot', { _patient: id, _slot: id, _move: id, _expected: '2026-12-02T00:00:00Z' }],
    ['hc_pilot_portal_cancel', { _appointment: id, _expected: '2026-12-02T00:00:00Z', _reason: 'Tester requested cancellation' }],
    ['hc_pilot_submit_checkin', { _appointment: id, _details: {}, _focus: 'routine', _ack: 'sample-checkin-v1', _fictional: true }],
    ['hc_pilot_review_checkin', { _submission: id, _decision: 'accepted', _expected: '2026-12-02T00:00:00Z' }],
  ] as const)('denies anonymous execution of %s', async (action, args) => {
    const { data, error } = await client.rpc(action, args);
    expect(data).toBeNull();
    expect(error?.code).toBe('42501');
  });
});