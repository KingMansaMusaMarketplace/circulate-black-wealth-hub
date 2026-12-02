import { VISIT_TYPES } from './scheduling';

// Presentation mirrors only; private database actions enforce the same boundaries.
export const SELF_BOOK_TYPES = VISIT_TYPES.filter((v) => v !== 'urgent');
export const WORK_LABELS = { note: 'Visit notes', lab: 'Orders', claim: 'Practice claims', billing_note: 'Billing review', followup: 'Follow-up' } as const;
export type WorkKind = keyof typeof WORK_LABELS;
export const FOLLOWUP_LABELS = ['Arrange follow-up appointment', 'Review pending results', 'Review medicines at follow-up', 'Contact tester in My Chart'] as const;
export const CHECKIN_ACK = 'sample-checkin-v1';
export const VISIT_FOCUS = { routine: 'Routine visit', medication_review: 'Medication review', results_review: 'Results review', other: 'Other planned visit' } as const;
export const DETAIL_FIELDS = [
  { key: 'phone', label: 'Fictional phone', max: 30 },
  { key: 'address_line', label: 'Fictional street address', max: 160 },
  { key: 'city', label: 'City', max: 80 },
  { key: 'state_region', label: 'State / region', max: 60 },
  { key: 'postal_code', label: 'Postal code', max: 20 },
  { key: 'preferred_language', label: 'Preferred language', max: 60 },
  { key: 'insurance_company', label: 'Sample insurer', max: 120 },
  { key: 'insurance_plan', label: 'Sample plan', max: 120 },
  { key: 'insurance_member_id', label: 'SAMPLE- member ID', max: 60 },
] as const;
// Keep the field list aligned with the server's exact allowlist (nine fields).
export type DetailKey = (typeof DETAIL_FIELDS)[number]['key'];
export type CheckinDetails = Record<DetailKey, string>;
export function patientDetails(patient: Partial<Record<DetailKey, unknown>>): CheckinDetails {
  return Object.fromEntries(DETAIL_FIELDS.map(({ key }) => [key, String(patient[key] ?? '')])) as CheckinDetails;
}
export const isFictionalPatient = (p: { is_real?: boolean; test_patient_confirmed?: boolean; archived_at?: unknown }) =>
  p.is_real !== true && p.test_patient_confirmed === true && !p.archived_at;
export const workRoles = (kind: WorkKind): string[] => ['claim', 'billing_note'].includes(kind) ? ['owner', 'doctor', 'biller'] : ['owner', 'doctor', 'nurse'];
export const canWork = (role: string | null | undefined, kind: WorkKind) => workRoles(kind).includes(role ?? '');
export const canCompleteWork = (kind: WorkKind) => kind === 'followup';
export const overdueWork = (due: string | null | undefined, status: string, now = new Date()) => !!due && status !== 'done' && Date.parse(due) < now.getTime();

export type BookableSlot = { id: string; provider_id: string; visit_type: string; duration_min: number; starts_at: string };
export function matchesMove(slot: BookableSlot, appt: Omit<BookableSlot, 'id'>): boolean {
  return slot.provider_id === appt.provider_id && slot.visit_type === appt.visit_type && slot.duration_min === Number(appt.duration_min) && slot.starts_at !== appt.starts_at;
}
export type Waiter = { id: string; patient_id: string; provider_id: string; visit_type: string; duration_min: number; earliest_at: string; latest_at: string; created_at: string; status: string; declined_slots?: string[] };
export function firstMatchingWaiter(slot: BookableSlot, entries: Waiter[]): Waiter | undefined {
  const time = Date.parse(slot.starts_at);
  return entries.filter((w) => w.status === 'waiting' && w.provider_id === slot.provider_id && w.visit_type === slot.visit_type && Number(w.duration_min) === Number(slot.duration_min)
    && time >= Date.parse(w.earliest_at) && time <= Date.parse(w.latest_at) && !w.declined_slots?.includes(slot.id))
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))[0];
}
export function validateSlot(start: Date | null, duration: number, type: string, now = new Date()): string | null {
  if (!start || start <= now || start.getTime() > now.getTime() + 400 * 86400000) return 'Choose a future time within 400 days.';
  if (![10, 15, 20, 30, 40, 60, 90].includes(duration)) return 'Choose a permitted appointment length.';
  if (!SELF_BOOK_TYPES.some((v) => v === type)) return 'Choose a non-urgent visit type.';
  return null;
}
export function validateCheckin(details: CheckinDetails, focus: string, ack: boolean, fictional: boolean): string | null {
  if (!ack || !fictional) return 'Acknowledge the sample form and confirm all details are made up.';
  if (!Object.hasOwn(VISIT_FOCUS, focus)) return 'Choose a visit focus.';
  if (Object.keys(details).length !== DETAIL_FIELDS.length) return 'Only the permitted patient details are accepted.';
  for (const { key, max } of DETAIL_FIELDS) {
    if (typeof details[key] !== 'string' || details[key].length > max || /\d{3}-\d{2}-\d{4}/.test(details[key])) return 'A field is too long or contains a prohibited identifier.';
  }
  if (details.phone && !/^555-01\d{2}$/.test(details.phone)) return 'Use a fictional phone such as 555-0101.';
  if (details.insurance_member_id && !/^SAMPLE-[A-Z0-9-]{1,50}$/.test(details.insurance_member_id)) return 'Use a SAMPLE- insurance member ID.';
  return null;
}
export function changedDetails(proposed: CheckinDetails, baseline: CheckinDetails) {
  return DETAIL_FIELDS.filter(({ key }) => proposed[key] !== baseline[key]);
}
// A conflict never overwrites a newer chart value; server review applies this same merge.
export function mergeReviewedDetails(current: CheckinDetails, baseline: CheckinDetails, proposed: CheckinDetails): CheckinDetails | null {
  const next = { ...current };
  for (const { key } of changedDetails(proposed, baseline)) {
    if (current[key] !== baseline[key]) return null;
    next[key] = proposed[key];
  }
  return next;
}