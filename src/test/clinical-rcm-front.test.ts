import { describe, expect, it } from 'vitest';
import { costEstimate, filingAlerts, nextPriorAuthSteps, priorAuthAlerts, validateEligibility, validatePriorAuth } from '@/lib/clinical/rcm-front';

const now = new Date('2026-11-29T12:00:00');

describe('insurance check', () => {
  it('requires payer and method and refuses SSNs', () => {
    expect(validateEligibility({ payer_name: 'Aetna', method: 'phone', copay_cents: 2500, deductible_left_cents: 0 })).toBeNull();
    expect(validateEligibility({ payer_name: 'Aetna', method: 'fax', copay_cents: null, deductible_left_cents: null })).not.toBeNull();
    expect(validateEligibility({ payer_name: 'Aetna', method: 'phone', copay_cents: null, deductible_left_cents: null, note: '123-45-6789' })).not.toBeNull();
  });
});

describe('prior authorization', () => {
  it('only moves forward and needs a number to approve', () => {
    expect(nextPriorAuthSteps('requested')).toEqual(['approved', 'denied']);
    expect(nextPriorAuthSteps('denied')).toEqual([]);
    expect(validatePriorAuth({ payer_name: 'Aetna', service: 'MRI knee', status: 'approved' })).not.toBeNull();
    expect(validatePriorAuth({ payer_name: 'Aetna', service: 'MRI knee', status: 'approved', auth_number: 'PA-77' })).toBeNull();
  });
  it('flags answers due soon and approvals ending soon', () => {
    const a = priorAuthAlerts([
      { id: 'due', status: 'requested', needed_by: '2026-12-01' },
      { id: 'late', status: 'requested', needed_by: '2026-11-20' },
      { id: 'fine', status: 'requested', needed_by: '2026-12-20' },
      { id: 'ending', status: 'approved', valid_through: '2026-12-03' },
    ], now);
    expect(a.map((x) => `${x.id}:${x.kind}`)).toEqual(['due:due', 'late:overdue', 'ending:ending']);
  });
});

describe('cost estimate', () => {
  it('self-pay pays the full charge', () => {
    expect(costEstimate({ chargesCents: 20000, selfPay: true, copayCents: 0, deductibleLeftCents: 0, coinsurancePct: 0 }).patientCents).toBe(20000);
  });
  it('insured pays copay, then deductible, then coinsurance', () => {
    // $200: $25 copay, $100 deductible, 20% of remaining $75 = $15 → $140
    expect(costEstimate({ chargesCents: 20000, selfPay: false, copayCents: 2500, deductibleLeftCents: 10000, coinsurancePct: 20 })).toEqual({ patientCents: 14000, insurerCents: 6000 });
  });
});

describe('filing deadline', () => {
  it('warns on unsent commercial claims near 90 days and skips self-pay and sent claims', () => {
    const a = filingAlerts([
      { id: 'old', status: 'draft', payer_name: 'Aetna', service_date: '2026-09-10' },
      { id: 'new', status: 'draft', payer_name: 'Aetna', service_date: '2026-11-20' },
      { id: 'mcare', status: 'ready', payer_name: 'Medicare', service_date: '2026-09-10' },
      { id: 'self', status: 'draft', payer_name: 'Self-pay', service_date: '2026-01-01' },
      { id: 'sent', status: 'practice_submitted', payer_name: 'Aetna', service_date: '2026-01-01' },
    ], now);
    expect(a.map((x) => x.id)).toEqual(['old']);
    expect(a[0].daysLeft).toBe(10);
  });
});
