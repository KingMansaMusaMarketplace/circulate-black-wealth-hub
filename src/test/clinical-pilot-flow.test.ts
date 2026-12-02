import { describe, expect, it } from 'vitest';
import { canCompleteWork, canWork, CHECKIN_ACK, firstMatchingWaiter, isFictionalPatient, matchesMove, mergeReviewedDetails, overdueWork, patientDetails, validateCheckin, validateSlot, type Waiter } from '@/lib/clinical/pilot-flow';
import { findConflict } from '@/lib/clinical/scheduling';

const now = new Date('2026-12-02T12:00:00Z');
const slot = { id: 'slot-1', provider_id: 'doctor-1', starts_at: '2026-12-03T15:00:00Z', duration_min: 20, visit_type: 'follow_up' };
const waiter = (id: string, created_at: string): Waiter => ({ id, patient_id: id, provider_id: 'doctor-1', visit_type: 'follow_up', duration_min: 20, earliest_at: '2026-12-03T00:00:00Z', latest_at: '2026-12-04T23:59:00Z', created_at, status: 'waiting', declined_slots: [] });

describe('fictional-only pilot additions', () => {
  it('refuses real, unattested and archived patients', () => {
    expect(isFictionalPatient({ is_real: false, test_patient_confirmed: true })).toBe(true);
    expect(isFictionalPatient({ is_real: true, test_patient_confirmed: true })).toBe(false);
    expect(isFictionalPatient({ is_real: false, test_patient_confirmed: false })).toBe(false);
    expect(isFictionalPatient({ is_real: false, test_patient_confirmed: true, archived_at: '2026-12-01' })).toBe(false);
  });
  it('keeps clinical work away from front desk and billers', () => {
    expect(canWork('front_desk', 'note')).toBe(false);
    expect(canWork('biller', 'lab')).toBe(false);
    expect(canWork('nurse', 'note')).toBe(true);
    expect(canWork('biller', 'claim')).toBe(true);
    expect(canWork('nurse', 'claim')).toBe(false);
  });
  it('cannot complete a note, order or claim using a task checkbox', () => {
    expect(canCompleteWork('followup')).toBe(true);
    for (const kind of ['note', 'lab', 'claim', 'billing_note'] as const) expect(canCompleteWork(kind)).toBe(false);
  });
  it('only marks unfinished work overdue once its actual due time passes', () => {
    expect(overdueWork('2026-12-02T11:59:00Z', 'open', now)).toBe(true);
    expect(overdueWork('2026-12-02T12:01:00Z', 'open', now)).toBe(false);
    expect(overdueWork('2026-12-02T11:59:00Z', 'done', now)).toBe(false);
    expect(overdueWork(null, 'open', now)).toBe(false);
  });
});

describe('published-slot booking and cancellation waitlist', () => {
  it('requires future permitted slots and excludes urgent self-booking', () => {
    expect(validateSlot(new Date(slot.starts_at), 20, 'follow_up', now)).toBeNull();
    expect(validateSlot(now, 20, 'follow_up', now)).not.toBeNull();
    expect(validateSlot(new Date(slot.starts_at), 240, 'follow_up', now)).not.toBeNull();
    expect(validateSlot(new Date(slot.starts_at), 20, 'urgent', now)).not.toBeNull();
  });
  it('uses the existing provider-overlap rule, including exact adjacent slots', () => {
    const booked = { ...slot, status: 'scheduled' };
    expect(findConflict([booked], { ...booked, id: 'other', starts_at: '2026-12-03T15:19:00Z' })).not.toBeNull();
    expect(findConflict([booked], { ...booked, id: 'other', starts_at: '2026-12-03T15:20:00Z' })).toBeNull();
  });
  it('moves only to the same provider, visit type and duration', () => {
    const appointment = { ...slot, starts_at: '2026-12-05T15:00:00Z' };
    expect(matchesMove(slot, appointment)).toBe(true);
    expect(matchesMove({ ...slot, provider_id: 'other' }, appointment)).toBe(false);
    expect(matchesMove({ ...slot, duration_min: 30 }, appointment)).toBe(false);
    expect(matchesMove({ ...slot, visit_type: 'annual' }, appointment)).toBe(false);
    expect(matchesMove(slot, slot)).toBe(false);
  });
  it('offers compatible slots in oldest-entry order, regardless of input order', () => {
    expect(firstMatchingWaiter(slot, [waiter('new', '2026-12-02T10:00:00Z'), waiter('old', '2026-12-01T10:00:00Z')])?.patient_id).toBe('old');
  });
  it('passes declined offers to the next compatible waiting patient', () => {
    expect(firstMatchingWaiter(slot, [{ ...waiter('old', '2026-12-01T10:00:00Z'), declined_slots: ['slot-1'] }, waiter('new', '2026-12-02T10:00:00Z')])?.patient_id).toBe('new');
  });
  it('does not offer slots outside dates, provider, duration or visit type, or to closed entries', () => {
    for (const patch of [{ provider_id: 'other' }, { visit_type: 'annual' }, { duration_min: 30 }, { status: 'booked' }, { earliest_at: '2026-12-04T00:00:00Z' }, { latest_at: '2026-12-03T14:59:00Z' }]) expect(firstMatchingWaiter(slot, [{ ...waiter('old', '2026-12-01T10:00:00Z'), ...patch }])).toBeUndefined();
  });
});

describe('staff-reviewed sample check-in', () => {
  const details = patientDetails({ phone: '555-0101', insurance_member_id: 'SAMPLE-1001' });
  it('requires the sample acknowledgment and made-up-data attestation', () => {
    expect(CHECKIN_ACK).toBe('sample-checkin-v1');
    expect(validateCheckin(details, 'routine', true, true)).toBeNull();
    expect(validateCheckin(details, 'routine', false, true)).not.toBeNull();
    expect(validateCheckin(details, 'routine', true, false)).not.toBeNull();
  });
  it('rejects non-sample phones, insurance IDs and Social Security numbers', () => {
    expect(validateCheckin({ ...details, phone: '312-900-6004' }, 'routine', true, true)).not.toBeNull();
    expect(validateCheckin({ ...details, insurance_member_id: 'REAL-123' }, 'routine', true, true)).not.toBeNull();
    expect(validateCheckin({ ...details, address_line: '123-45-6789' }, 'routine', true, true)).not.toBeNull();
  });
  it('rejects extra fields and arbitrary clinical focus text', () => {
    expect(validateCheckin({ ...details, status: 'checked_in' } as typeof details, 'routine', true, true)).not.toBeNull();
    expect(validateCheckin(details, 'a real symptom narrative', true, true)).not.toBeNull();
    expect(validateCheckin(details, 'toString', true, true)).not.toBeNull();
  });
  it('merges only changed details, preserves newer unrelated fields and never returns appointment status', () => {
    const proposed = { ...details, city: 'Sample City' };
    const merged = mergeReviewedDetails({ ...details, preferred_language: 'French' }, details, proposed);
    expect(merged?.city).toBe('Sample City');
    expect(merged?.preferred_language).toBe('French');
    expect(Object.keys(merged ?? {})).toHaveLength(9);
    expect(merged).not.toHaveProperty('status');
  });
  it('refuses to overwrite a chart value changed after submission', () => {
    expect(mergeReviewedDetails({ ...details, city: 'Newer City' }, details, { ...details, city: 'Proposed City' })).toBeNull();
  });
});