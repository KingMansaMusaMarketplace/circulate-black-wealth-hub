import { describe, expect, it } from 'vitest';
import { buildAthenaBriefing } from '@/lib/clinical/athena-copilot';

describe('athena sandbox source-only briefing', () => {
  it('keeps dated historical source evidence in newest-first order and undated evidence last', () => {
    const b = buildAthenaBriefing([
      { resourceType: 'Condition', id: 'c1', code: { text: 'Historical condition' }, recordedDate: '2024-01-01', clinicalStatus: { coding: [{ code: 'resolved' }] } },
      { resourceType: 'AllergyIntolerance', id: 'a1', code: { text: 'Test allergy' } },
      { resourceType: 'Observation', id: 'o1', code: { text: 'Creatinine' }, valueQuantity: { value: 1.2, unit: 'mg/dL' }, effectiveDateTime: '2025-03-02', status: 'final' },
    ]);
    expect(b.evidence.map(e => e.id)).toEqual(['Observation/o1', 'Condition/c1', 'AllergyIntolerance/a1']);
    expect(b.evidence[0].value).toBe('1.2 mg/dL');
    expect(b.evidence[1].status).toBe('resolved');
    expect(b.evidence[2].date).toBeNull();
  });
  it('does not treat an unavailable allergy lookup as a clear allergy history', () => {
    const b = buildAthenaBriefing([{ resourceType: 'AllergyIntolerance', id: 'stale', code: { text: 'Stale result' } }], { allergies: false });
    expect(b.unavailable).toEqual(['allergies']);
    expect(b.evidence).toEqual([]);
  });
  it('requires a literal resource ID for displayed clinical evidence', () => {
    expect(buildAthenaBriefing([{ resourceType: 'Condition', code: { text: 'Unsupported' } }]).evidence).toEqual([]);
  });
  it('does not turn cancelled or erroneous observations into laboratory evidence', () => {
    expect(buildAthenaBriefing(['cancelled', 'entered-in-error'].map(status => ({ resourceType: 'Observation', id: status, status, valueQuantity: { value: 9 } }))).evidence).toEqual([]);
  });
  it('never supplies a missing laboratory unit or date', () => {
    const row = buildAthenaBriefing([{ resourceType: 'Observation', id: 'o2', valueQuantity: { value: 2 } }]).evidence[0];
    expect(row.value).toBe('2 (unit not supplied)');
    expect(row.date).toBeNull();
  });
});