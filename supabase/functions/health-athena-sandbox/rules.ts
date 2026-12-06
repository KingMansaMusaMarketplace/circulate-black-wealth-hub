// Fixed athenahealth PREVIEW (sandbox) target. Only the shared test practice is allowed.
export const ATHENA_BASE = 'https://api.preview.platform.athenahealth.com';
export const ATHENA_PRACTICE = '195900';
export const ATHENA_SCOPE = 'system/Patient.read system/Condition.read system/MedicationRequest.read system/AllergyIntolerance.read system/Observation.read system/Encounter.read system/DocumentReference.read';
const PATIENT_ID = /^a-195900\.E-\d{1,10}$/;
const NAME = /^[A-Za-z][A-Za-z' -]{1,39}$/;

export function athenaVisitPaths(patientId: string) {
  const practice = `ah-practice=Organization/a-1.Practice-${ATHENA_PRACTICE}`;
  return {
    encounters: `Encounter?patient=${patientId}&${practice}&_count=20`,
    noteTitles: `DocumentReference?patient=${patientId}&category=clinical-note&${practice}&_count=20`,
  };
}

type Resource = Record<string, unknown>;
const object = (v: unknown): Resource => v && typeof v === 'object' && !Array.isArray(v) ? v as Resource : {};
const list = (v: unknown): unknown[] => Array.isArray(v) ? v : [];
const text = (v: unknown) => typeof v === 'string' ? v : '';
const resources = (bundle: unknown, resourceType: string): Resource[] => list(object(bundle).entry).map(e => object(object(e).resource)).filter(r => r.resourceType === resourceType);

// Return only the visit and title fields used by the briefing; never forward note bodies or attachment links.
export function encounterVisitResources(bundle: unknown): Resource[] {
  return resources(bundle, 'Encounter').map(r => ({
    resourceType: 'Encounter', id: text(r.id), status: text(r.status), class: r.class, type: r.type,
    period: { start: text(object(r.period).start), end: text(object(r.period).end) },
    location: list(r.location).map(v => ({ location: { display: text(object(object(v).location).display) } })),
    serviceProvider: { display: text(object(r.serviceProvider).display) },
  }));
}
export function clinicalNoteTitleResources(bundle: unknown): Resource[] {
  return resources(bundle, 'DocumentReference').map(r => ({
    resourceType: 'DocumentReference', id: text(r.id), status: text(r.status), docStatus: text(r.docStatus),
    description: text(r.description), type: r.type, date: text(r.date),
    context: { period: { start: text(object(object(r.context).period).start) } },
  }));
}

export type AthenaRequest = { action: 'search'; family: string } | { action: 'chart'; patientId: string };

export function parseAthenaRequest(body: unknown): AthenaRequest | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  if (b.action === 'search' && typeof b.family === 'string' && NAME.test(b.family.trim())) return { action: 'search', family: b.family.trim() };
  if (b.action === 'chart' && typeof b.patientId === 'string' && PATIENT_ID.test(b.patientId)) return { action: 'chart', patientId: b.patientId };
  return null;
}
