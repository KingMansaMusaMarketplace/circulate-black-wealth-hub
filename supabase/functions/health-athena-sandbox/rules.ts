// Fixed athenahealth PREVIEW (sandbox) target. Only the shared test practice is allowed.
export const ATHENA_BASE = 'https://api.preview.platform.athenahealth.com';
export const ATHENA_PRACTICE = '195900';
export const ATHENA_SCOPE = 'system/Patient.read system/Condition.read system/MedicationRequest.read system/AllergyIntolerance.read system/Observation.read';
const PATIENT_ID = /^a-195900\.E-\d{1,10}$/;
const NAME = /^[A-Za-z][A-Za-z' -]{1,39}$/;

export type AthenaRequest = { action: 'search'; family: string } | { action: 'chart'; patientId: string };

export function parseAthenaRequest(body: unknown): AthenaRequest | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  if (b.action === 'search' && typeof b.family === 'string' && NAME.test(b.family.trim())) return { action: 'search', family: b.family.trim() };
  if (b.action === 'chart' && typeof b.patientId === 'string' && PATIENT_ID.test(b.patientId)) return { action: 'chart', patientId: b.patientId };
  return null;
}
