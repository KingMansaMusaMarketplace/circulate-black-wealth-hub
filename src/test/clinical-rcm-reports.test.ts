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
