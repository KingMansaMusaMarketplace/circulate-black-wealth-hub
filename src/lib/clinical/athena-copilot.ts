/** Source-only athenahealth sandbox briefing. No AI, clinical inference or persistence. */
export type SourceResource = Record<string, unknown>;
export type AthenaSection = 'conditions' | 'medicines' | 'allergies' | 'laboratories' | 'visits' | 'noteTitles';
export type AthenaAvailability = Partial<Record<AthenaSection, boolean>>;
export type Evidence = { id: string; kind: AthenaSection; label: string; value: string; date: string | null; status: string };
export type AthenaBriefing = { evidence: Evidence[]; gaps: string[]; unavailable: AthenaSection[] };

const object = (v: unknown): SourceResource => v && typeof v === 'object' && !Array.isArray(v) ? v as SourceResource : {};
const text = (v: unknown) => typeof v === 'string' ? v : '';
const list = (v: unknown): unknown[] => Array.isArray(v) ? v : [];
const concept = (v: unknown) => {
  const c = object(v);
  return text(c.text) || list(c.coding).map(x => text(object(x).display)).find(Boolean) || 'Label not supplied';
};
const status = (v: unknown) => text(list(object(v).coding).map(x => object(x).code).find(Boolean)) || 'Not supplied';
const date = (v: unknown) => /^\d{4}-\d{2}-\d{2}/.test(text(v)) ? text(v).slice(0, 10) : null;
export const ATHENA_SECTION_LABELS: Record<AthenaSection, string> = {
  conditions: 'Conditions', medicines: 'Medication orders', allergies: 'Allergies', laboratories: 'Laboratory observations',
  visits: 'Completed past visits', noteTitles: 'Clinical-note titles',
};

export function buildAthenaBriefing(resources: SourceResource[], availability: AthenaAvailability = {}): AthenaBriefing {
  const evidence: Evidence[] = [];
  for (const r of resources) {
    const id = text(r.id);
    // A literal resource identifier is required for each displayed source citation.
    if (!id) continue;
    let row: Omit<Evidence, 'id'> | null = null;
    if (r.resourceType === 'Condition') row = { kind: 'conditions', label: concept(r.code), value: 'Recorded condition', date: date(r.onsetDateTime) || date(r.recordedDate), status: status(r.clinicalStatus) };
    if (r.resourceType === 'MedicationRequest') row = { kind: 'medicines', label: r.medicationCodeableConcept ? concept(r.medicationCodeableConcept) : text(object(r.medicationReference).display) || 'Medication name not supplied', value: 'Recorded medication order; current use unverified', date: date(r.authoredOn), status: text(r.status) || 'Not supplied' };
    if (r.resourceType === 'AllergyIntolerance') row = { kind: 'allergies', label: concept(r.code), value: `Verification: ${status(r.verificationStatus)}`, date: date(r.recordedDate), status: status(r.clinicalStatus) };
    if (r.resourceType === 'Observation') {
      if (['entered-in-error', 'cancelled'].includes(text(r.status))) continue;
      const q = object(r.valueQuantity);
      const value = typeof q.value === 'number' && Number.isFinite(q.value) ? `${q.value} ${text(q.unit) || text(q.code) || '(unit not supplied)'}` : text(r.valueString) || (r.valueCodeableConcept ? concept(r.valueCodeableConcept) : 'Result not supplied');
      row = { kind: 'laboratories', label: concept(r.code), value, date: date(r.effectiveDateTime) || date(object(r.effectivePeriod).start) || date(r.issued), status: text(r.status) || 'Not supplied' };
    }
    if (r.resourceType === 'Encounter') {
      // A planned or cancelled encounter is not a completed past visit.
      if (text(r.status) !== 'finished') continue;
      const type = list(r.type).map(v => concept(v)).find(v => v !== 'Label not supplied') || text(object(r.class).display) || text(object(r.class).code) || 'Visit type not supplied';
      const places = [...list(r.location).map(v => text(object(object(v).location).display)), text(object(r.serviceProvider).display)].filter(Boolean);
      row = { kind: 'visits', label: type, value: `Where: ${places.join('; ') || 'Not supplied'}`, date: date(object(r.period).start) || date(object(r.period).end), status: text(r.status) };
    }
    if (r.resourceType === 'DocumentReference') {
      // Titles and metadata only: attachment data and links are deliberately ignored.
      if (['entered-in-error', 'superseded'].includes(text(r.status)) || text(r.docStatus) === 'entered-in-error') continue;
      const type = concept(r.type);
      const attachmentTitle = list(r.content).map(v => text(object(object(v).attachment).title)).find(Boolean);
      const title = text(r.description) || (type !== 'Label not supplied' ? type : '') || attachmentTitle || 'Title not supplied';
      const documentStatus = [text(r.status), text(r.docStatus)].filter(Boolean).join(' / ') || 'Not supplied';
      row = { kind: 'noteTitles', label: title, value: 'Title only; document content not retrieved.', date: date(r.date) || date(object(object(r.context).period).start), status: documentStatus };
    }
    if (row && availability[row.kind] !== false) evidence.push({ id: `${text(r.resourceType)}/${id}`, ...row });
  }
  evidence.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || a.id.localeCompare(b.id));
  const kinds = Object.keys(ATHENA_SECTION_LABELS) as AthenaSection[];
  const unavailable = kinds.filter(k => availability[k] === false);
  const gaps = kinds.filter(k => !evidence.some(e => e.kind === k)).map(k => availability[k] === false
    ? `${ATHENA_SECTION_LABELS[k]} could not be retrieved. Status unknown.`
    : `No ${ATHENA_SECTION_LABELS[k].toLowerCase()} returned in this limited read. Status unknown.`);
  gaps.push('Visit reason, current symptoms, examination and clinician assessment have not been collected.');
  gaps.push('Preventive-care completeness, medication safety and billing eligibility have not been assessed.');
  return { evidence, gaps, unavailable };
}