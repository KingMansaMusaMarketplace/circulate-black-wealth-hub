import { describe, expect, it } from 'vitest';
import { billingReport } from '@/lib/clinical/rcm';

const c = (status: string, payer: string, total: number, extra: Record<string, unknown> = {}) => ({ status, payer_name: payer, total_cents: total, ...extra });

describe('billing reports', () => {
  it('computes clean-claim, denial and collection rates and days to paid', () => {
    const r = billingReport([
      c('practice_paid', 'Aetna', 10000, { paid_cents: 8000, submitted_at: '2026-11-01T00:00:00Z', closed_at: '2026-11-11T00:00:00Z' }),
      c('practice_paid', 'Aetna', 10000, { paid_cents: 10000, submitted_at: '2026-11-01T00:00:00Z', closed_at: '2026-11-21T00:00:00Z' }),
      c('practice_denied', 'Cigna', 5000, { denial_reason: 'Not medically necessary' }),
      c('practice_submitted', 'Cigna', 5000),
      c('draft', 'Aetna', 99999),
    ]);
    expect(r.sentCount).toBe(4);
    expect(r.cleanClaimRate).toBe(67);
    expect(r.denialRate).toBe(33);
    expect(r.collectionRate).toBe(60);
    expect(r.avgDaysToPaid).toBe(15);
    expect(r.payers.find((p) => p.payer === 'Cigna')?.denialRate).toBe(100);
    expect(r.reasons[0]).toMatchObject({ key: 'necessity', count: 1 });
  });
  it('shows no rate when nothing has been decided yet', () => {
    expect(billingReport([c('practice_submitted', 'Aetna', 100)]).cleanClaimRate).toBeNull();
  });
});

import { appealTracker, patientStatement, STATEMENT_STAMP } from '@/lib/clinical/rcm';
describe('appeal tracking', () => {
  it('counts days left from the denial date using typical payer windows', () => {
    const now = new Date('2026-11-29T00:00:00Z');
    const t = appealTracker([
      { id: 'a', status: 'practice_denied', payer_name: 'Medicare', closed_at: '2026-08-01T00:00:00Z' },
      { id: 'b', status: 'practice_denied', payer_name: 'Aetna', closed_at: '2026-11-19T00:00:00Z' },
      { id: 'c', status: 'practice_paid', payer_name: 'Aetna', closed_at: '2026-11-19T00:00:00Z' },
    ], now);
    expect(t.map((x) => x.id)).toEqual(['a', 'b']);
    expect(t[0]).toMatchObject({ limit: 120, daysLeft: 0, level: 'urgent' });
    expect(t[1]).toMatchObject({ limit: 180, daysLeft: 170, level: 'ok' });
  });
});
describe('patient statement', () => {
  it('shows what the patient still owes and the practice stamp', () => {
    const text = patientStatement({ patientName: 'Test Patient', serviceDate: '2026-11-01', payer: 'Aetna', totalCents: 20000, today: new Date('2026-11-29'),
      postings: [{ kind: 'insurer_payment', amount_cents: 15000 }, { kind: 'patient_responsibility', amount_cents: 4000 }, { kind: 'patient_payment', amount_cents: 1500 }] });
    expect(text.startsWith(STATEMENT_STAMP)).toBe(true);
    expect(text).toContain('AMOUNT YOU OWE: $25.00');
  });
});
