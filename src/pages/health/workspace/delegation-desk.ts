// Fixed fictional fixtures for the Delegation Desk rehearsal. No input, persistence or transport.
// The case wording lives on the server and is read here only after the approved material has arrived.
import { clinicalPack } from './private-store';

export const DELEGATION_PATIENT: string = clinicalPack().delegation.patient;

/** Numbered fictional chart excerpts used to pre-answer order questions. */
export const DELEGATION_CHART: readonly string[] = clinicalPack().delegation.chart;

/** Fictional spoken request from the doctor; turned into drafts by fixed rules, never by free text. */
export const SPOKEN_REQUEST: string = clinicalPack().delegation.spokenRequest;

export type OrderQuestion = { question: string; answer: 'yes' | 'no' | 'unknown'; sourceLine: number | null };
export type DraftOrder = { id: string; kind: 'Imaging' | 'Laboratory' | 'Prescription'; summary: string; timing: string; questions: OrderQuestion[] };

export const DRAFT_ORDERS: readonly DraftOrder[] = clinicalPack().delegation.orders;

export type InboxRoute = 'staff_protocol' | 'doctor_judgment';
export type InboxItem = { id: string; type: string; text: string; route: InboxRoute; reason: string };

/** Sample standing rules the doctor would approve in advance (illustrative wording, not legal or clinical policy). */
export const STANDING_RULES: readonly string[] = [
  'Routine refill of a stable, unchanged medicine seen within 12 months → staff prepares, doctor signs.',
  'Forms and records requests → staff completes, doctor signs.',
  'Any new symptom, abnormal result or medicine change → doctor reviews.',
];

export const INBOX_ITEMS: readonly InboxItem[] = clinicalPack().delegation.inbox;

export const LOCKED_ACTIONS = ['Send to pharmacy', 'Send to laboratory', 'Schedule imaging', 'Submit to insurer', 'Reply to patient'] as const;

export function routedCounts() {
  const staff = INBOX_ITEMS.filter((i) => i.route === 'staff_protocol').length;
  return { staff, doctor: INBOX_ITEMS.length - staff };
}
