import type { DraftOrder, InboxItem } from './delegation-desk';

/** Fictional case wording sent by the server after the approval check; the app itself carries none of it. */
export type ClinicalPack = {
  delegation: { patient: string; chart: string[]; spokenRequest: string; orders: DraftOrder[]; inbox: InboxItem[] };
  cardiology: { title: string; transcript: string[] };
  review: {
    patient: string;
    pages: { page: number; file: string; date: string; text: string }[];
    flags: { title: string; detail: string; sources: { page: number; quote: string }[] }[];
  };
};

let pack: ClinicalPack | null = null;

export function isClinicalPack(value: unknown): value is ClinicalPack {
  const v = value as ClinicalPack | null;
  return !!v && typeof v === 'object'
    && typeof v.delegation?.patient === 'string' && Array.isArray(v.delegation.chart) && typeof v.delegation.spokenRequest === 'string'
    && Array.isArray(v.delegation.orders) && Array.isArray(v.delegation.inbox)
    && typeof v.cardiology?.title === 'string' && Array.isArray(v.cardiology.transcript) && v.cardiology.transcript.length > 0
    && typeof v.review?.patient === 'string' && Array.isArray(v.review.pages) && v.review.pages.length > 0 && Array.isArray(v.review.flags);
}

export function primeClinicalPack(value: unknown) {
  if (!isClinicalPack(value)) throw new Error('Approved sample material is not available');
  pack = value;
}

export const hasClinicalPack = () => pack !== null;

/** Private screens are loaded only after priming, so a missing pack means the approval path was skipped. */
export function clinicalPack(): ClinicalPack {
  if (!pack) throw new Error('Approved sample material is not loaded');
  return pack;
}
