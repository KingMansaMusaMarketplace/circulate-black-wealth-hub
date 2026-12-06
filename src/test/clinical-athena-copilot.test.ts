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
  it('shows only completed visits with their date, type, location and source ID', () => {
    const b = buildAthenaBriefing([
      { resourceType: 'Encounter', id: 'finished', status: 'finished', type: [{ text: 'Office visit' }], period: { start: '2026-01-02T09:00:00Z' }, location: [{ location: { display: 'Test Clinic' } }] },
      { resourceType: 'Encounter', id: 'planned', status: 'planned', type: [{ text: 'Future visit' }], period: { start: '2027-01-02' } },
      { resourceType: 'Encounter', id: 'cancelled', status: 'cancelled', type: [{ text: 'Cancelled visit' }] },
    ]);
    expect(b.evidence).toEqual([{ id: 'Encounter/finished', kind: 'visits', label: 'Office visit', value: 'Where: Test Clinic', date: '2026-01-02', status: 'finished' }]);
  });
  it('shows current clinical-note titles without retrieving or presenting note contents', () => {
    const b = buildAthenaBriefing([
      { resourceType: 'DocumentReference', id: 'note1', status: 'current', docStatus: 'final', description: 'Follow-up note', date: '2026-02-03T10:00:00Z', content: [{ attachment: { title: 'Attachment title', data: 'must-not-appear' } }] },
      { resourceType: 'DocumentReference', id: 'old', status: 'superseded', description: 'Old note' },
      { resourceType: 'DocumentReference', id: 'error', status: 'entered-in-error', description: 'Erroneous note' },
    ]);
    expect(b.evidence).toEqual([{ id: 'DocumentReference/note1', kind: 'noteTitles', label: 'Follow-up note', value: 'Title only; document content not retrieved.', date: '2026-02-03', status: 'current / final' }]);
    expect(JSON.stringify(b)).not.toContain('must-not-appear');
  });
  it('keeps failed visit and note-title reads explicitly unknown', () => {
    const b = buildAthenaBriefing([
      { resourceType: 'Encounter', id: 'stale-visit', status: 'finished' },
      { resourceType: 'DocumentReference', id: 'stale-note', status: 'current', description: 'Stale note' },
    ], { visits: false, noteTitles: false });
    expect(b.evidence).toEqual([]);
    expect(b.unavailable).toEqual(['visits', 'noteTitles']);
    expect(b.gaps).toContain('Completed past visits could not be retrieved. Status unknown.');
    expect(b.gaps).toContain('Clinical-note titles could not be retrieved. Status unknown.');
  });
});