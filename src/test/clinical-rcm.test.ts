import { describe, expect, it } from 'vitest';
import { agingSummary, classifyDenial, draftAppealLetter, prebillScrub, scrubBlocks, APPEAL_STAMP } from '@/lib/clinical/rcm';

const line = { code: '99213', modifier: null, units: 1, charge_cents: 12500, dx_pointers: [1] };

describe('pre-billing check', () => {
  it('blocks claims without a signed assessment, diagnosis or charges', () => {
    expect(scrubBlocks(prebillScrub({ payer_name: 'Aetna', member_id: 'X1', diagnosis_codes: [], lines: [] }, null))).toBe(true);
  });
  it('passes a complete claim and warns on a missing member ID', () => {
    const ok = prebillScrub({ payer_name: 'Aetna', member_id: 'X1', diagnosis_codes: ['E11.9'], lines: [line] }, { assessment: 'Type 2 diabetes, stable' });
    expect(ok).toEqual([]);
    const noMember = prebillScrub({ payer_name: 'Aetna', member_id: '', diagnosis_codes: ['E11.9'], lines: [line] }, { assessment: 'Stable' });
    expect(noMember.map((f) => f.id)).toEqual(['no-member']);
    expect(scrubBlocks(noMember)).toBe(false);
  });
  it('flags duplicate lines and unlinked diagnoses', () => {
    const f = prebillScrub({ payer_name: 'Self-pay', diagnosis_codes: ['E11.9', 'I10'], lines: [line, line] }, { assessment: 'Stable' });
    expect(f.map((x) => x.id)).toEqual(['line-1-dup', 'dx-1-unused']);
  });
});

describe('denial queue', () => {
  it('sorts insurer reasons into standard categories', () => {
    expect(classifyDenial('Not medically necessary')).toBe('necessity');
    expect(classifyDenial('CO-197 no prior auth')).toBe('prior_auth');
    expect(classifyDenial('Missing modifier 25')).toBe('missing_info');
    expect(classifyDenial('Duplicate claim')).toBe('duplicate');
    expect(classifyDenial('Something odd')).toBe('other');
  });
});

describe('aging', () => {
  it('counts only unpaid sent or denied claims by age', () => {
    const now = new Date('2026-11-29T00:00:00Z');
    const rows = [
      { status: 'practice_submitted', total_cents: 100, submitted_at: '2026-11-20T00:00:00Z' },
      { status: 'practice_denied', total_cents: 200, submitted_at: '2026-09-01T00:00:00Z' },
      { status: 'practice_paid', total_cents: 999, submitted_at: '2026-11-20T00:00:00Z' },
      { status: 'void', total_cents: 999, submitted_at: '2026-01-01T00:00:00Z' },
    ];
    const a = agingSummary(rows, now);
    expect(a[0]).toMatchObject({ cents: 100, count: 1 });
    expect(a[2]).toMatchObject({ cents: 200, count: 1 });
    expect(a.reduce((t, b) => t + b.cents, 0)).toBe(300);
  });
});

describe('appeal letter', () => {
  it('quotes the signed assessment verbatim and leaves the signature for the clinician', () => {
    const text = draftAppealLetter({
      claim: { service_date: '2026-11-02', payer_name: 'Aetna', member_id: null, diagnosis_codes: ['E11.9'], lines: [line], denial_reason: 'Not medically necessary' },
      assessment: 'Uncontrolled type 2 diabetes, A1c 9.1%', patientName: 'Test Patient', today: new Date('2026-11-29T00:00:00Z'),
    });
    expect(text.startsWith(APPEAL_STAMP)).toBe(true);
    expect(text).toContain('“Uncontrolled type 2 diabetes, A1c 9.1%”');
    expect(text).toContain('[Treating clinician signature]');
    expect(text).toContain('[clinic to supply]');
  });
});

import { postingSummary, validatePosting } from '@/lib/clinical/rcm';
describe('payment posting', () => {
  const posts = [{ kind: 'insurer_payment', amount_cents: 8000 }, { kind: 'write_off', amount_cents: 2500 }, { kind: 'patient_responsibility', amount_cents: 2000 }, { kind: 'patient_payment', amount_cents: 500 }];
  it('settles the claim from insurer, write-off and patient share', () => {
    expect(postingSummary(12500, posts)).toMatchObject({ insurerBalance: 0, patientBalance: 1500 });
  });
  it('refuses entries beyond what is still open', () => {
    expect(validatePosting('insurer_payment', 1, 12500, posts, '')).not.toBeNull();
    expect(validatePosting('patient_payment', 1500, 12500, posts, '')).toBeNull();
    expect(validatePosting('patient_payment', 1501, 12500, posts, '')).not.toBeNull();
  });
});
