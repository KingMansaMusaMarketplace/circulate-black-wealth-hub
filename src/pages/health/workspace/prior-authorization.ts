import { findVisit, lineSum } from './sample-visits';

export const AUTHORIZATION_VISIT_ID = 'visit-knee-v1';
const evidence = [
  { label: 'Requested service', line: 8, sum: '25032d8c' },
  { label: 'Reported injury', line: 2, sum: '5953e9ff' },
  { label: 'Reported symptoms', line: 3, sum: '621d97f5' },
  { label: 'Recorded examination', line: 4, sum: '694ceecd' },
  { label: 'Examination limitation', line: 5, sum: 'e7b9a625' },
  { label: 'Unconfirmed clinical concern', line: 6, sum: 'd33242d6' },
] as const;

export function validateAuthorizationEvidence(items: ReadonlyArray<{ line: number; quote: string }>, visitId: string) {
  const visit = findVisit(visitId);
  if (visitId !== AUTHORIZATION_VISIT_ID || !visit) throw new Error('Unknown authorization sample');
  for (const item of items) {
    if (!Number.isInteger(item.line) || visit.lines[item.line - 1] !== item.quote) {
      throw new Error('Authorization source mismatch');
    }
  }
}

/** Fixed sample assembly only; no clinical text input, payer decision, or submission. */
export function prepareAuthorizationPacket(visitId: string) {
  const visit = findVisit(visitId);
  if (visitId !== AUTHORIZATION_VISIT_ID || !visit) throw new Error('Unknown authorization sample');
  const cited = evidence.map(({ label, line, sum }) => {
    const quote = visit.lines[line - 1];
    if (typeof quote !== 'string' || lineSum(quote) !== sum) throw new Error('Authorization source mismatch');
    return { label, line, quote };
  });
  validateAuthorizationEvidence(cited, visitId);
  return {
    visitId,
    evidence: cited,
    gaps: [
      { id: 'identity', label: 'Patient identifiers, insurer and member ID are absent from this transcript.' },
      { id: 'order', label: 'A signed imaging order, ordering clinician and service date are not supplied.' },
      { id: 'rationale', label: 'The doctor must confirm the written clinical rationale; the suspected injury is not a confirmed diagnosis.' },
      { id: 'payer', label: 'The insurer’s authorization rules and required attachments have not been verified.' },
      { id: 'appeal', label: 'No denial letter is supplied. An appeal cannot be prepared from this sample.' },
    ],
    status: 'awaiting_doctor_review' as const,
    fictional: true as const,
    canSubmit: false as const,
    canExport: false as const,
    isMedicalNecessityDecision: false as const,
  };
}

export type AuthorizationPacket = ReturnType<typeof prepareAuthorizationPacket>;