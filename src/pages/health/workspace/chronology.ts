import { clinicalPack } from './private-store';

// Same id as the review function's built-in case; the record pages themselves arrive only after approval.
export const SAMPLE_CASE_ID = 'fictional-cme-v1';

export type EventKind = 'history' | 'incident' | 'imaging' | 'therapy' | 'follow_up' | 'index';
export type ChronologySource = { page: number; quote: string; excerpt?: number };
export type ChronologyEvent = { page: number; file: string; date: string | null; kind: EventKind; title: string; text: string };
export type ChronologyFlag = { title: string; detail: string; sources: ChronologySource[] };
const CLASSIFICATION: { kind: EventKind; title: string }[] = [
  { kind: 'history', title: 'Pre-incident primary care' },
  { kind: 'incident', title: 'Collision & emergency visit' },
  { kind: 'imaging', title: 'Lumbar MRI' },
  { kind: 'therapy', title: 'Physical therapy visit' },
  { kind: 'follow_up', title: 'Spine follow-up' },
  { kind: 'index', title: 'Bundle index — date unavailable' },
];

export function buildSampleChronology(caseId: string) {
  if (caseId !== SAMPLE_CASE_ID) throw new Error('Only the built-in fictional case is available.');
  const SAMPLE_PAGES = clinicalPack().review.pages;
  const events: ChronologyEvent[] = SAMPLE_PAGES.map((page, index) => {
    const category = CLASSIFICATION[index];
    if (!category) throw new Error('Sample classification unavailable.');
    return { ...page, date: page.date === 'Not stated' ? null : page.date, ...category };
  }).sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999') || a.page - b.page);
  const flags: ChronologyFlag[] = clinicalPack().review.flags.map(flag => ({ ...flag, sources: flag.sources.map(source => ({ ...source })) }));
  for (const flag of flags) {
    for (const source of flag.sources) {
      const page = SAMPLE_PAGES.find((item) => item.page === source.page);
      if (!page?.text.includes(source.quote)) throw new Error('Chronology source could not be verified.');
    }
  }
  // Number each quotation by where it sits on its page, so the same sentence
  // always carries the same excerpt number wherever it is cited.
  const quotesByPage = new Map<number, string[]>();
  for (const source of flags.flatMap((flag) => flag.sources)) {
    const list = quotesByPage.get(source.page) ?? [];
    if (!list.includes(source.quote)) list.push(source.quote);
    quotesByPage.set(source.page, list);
  }
  for (const [pageNumber, quotes] of quotesByPage) {
    const text = SAMPLE_PAGES.find((item) => item.page === pageNumber)!.text;
    quotes.sort((a, b) => text.indexOf(a) - text.indexOf(b));
  }
  for (const source of flags.flatMap((flag) => flag.sources)) {
    source.excerpt = quotesByPage.get(source.page)!.indexOf(source.quote) + 1;
  }
  return { caseId, events, flags };
}

export function filterChronology(events: ChronologyEvent[], kind: EventKind | 'all') {
  return kind === 'all' ? events : events.filter((event) => event.kind === kind);
}