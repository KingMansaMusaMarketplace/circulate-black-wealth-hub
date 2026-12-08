// Pure checks for the rehearsal visit scribe. Mirrors src/lib/clinical/scribe.ts limits.
export const TRANSCRIPT_MIN_CHARS = 60;
/** About 20 minutes of conversation. */
export const TRANSCRIPT_MAX_CHARS = 30000;
export const MAX_LINES_PER_SECTION = 15;
export const LINE_MAX_CHARS = 400;
export const MIN_QUOTE_WORDS = 3;
export const MAX_OPEN_QUESTIONS = 10;
/** Drafts per signed-in person per 10 minutes. */
export const RATE_LIMIT = 10;
export const SECTIONS = ['subjective', 'objective', 'assessment', 'plan'] as const;
export type SectionKey = (typeof SECTIONS)[number];
export type DraftLine = { text: string; quote: string };
export type ScribeDraft = { visit_reason: string; open_questions: string[] } & Record<SectionKey, DraftLine[]>;

const SSN = /\b\d{3}[- ]?\d{2}[- ]?\d{4}\b/;
export const containsSsn = (text: string) => SSN.test(text);
export const canDraftVisit = (role: unknown) => role === 'owner' || role === 'doctor' || role === 'nurse';
export const isTestPatient = (row: { is_real?: unknown } | null | undefined) => !!row && row.is_real === false;

/** Lower case, letters and digits only, single spaces: so punctuation and capitals from the speech service don't matter. */
export const normalize = (text: string) => text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim();

export function checkTranscript(value: unknown): { ok: true; transcript: string } | { ok: false; error: string } {
  if (typeof value !== 'string') return { ok: false, error: 'The visit words did not arrive. Please record again.' };
  const transcript = value.replace(/\s+/g, ' ').trim();
  if (transcript.length < TRANSCRIPT_MIN_CHARS) return { ok: false, error: 'Not enough was said to draft a note. Record a longer rehearsal visit.' };
  if (transcript.length > TRANSCRIPT_MAX_CHARS) return { ok: false, error: 'That visit was too long to draft in one go. Keep a rehearsal visit under 20 minutes.' };
  if (containsSsn(transcript)) return { ok: false, error: 'The recording seems to include a Social Security number, so nothing was drafted. Record again without it.' };
  return { ok: true, transcript };
}

/** A line stays only when its quote really appears, word for word, in what was said. */
export function quoteSupported(quote: string, normalizedTranscript: string): boolean {
  const q = normalize(quote);
  return q.split(' ').filter(Boolean).length >= MIN_QUOTE_WORDS && normalizedTranscript.includes(q);
}

/** Drops every line the conversation does not back up; never rewrites one. */
export function keepSupported(draft: ScribeDraft, transcript: string): { draft: ScribeDraft; dropped: number } {
  const source = normalize(transcript);
  let dropped = 0;
  const out = { visit_reason: '', open_questions: [] as string[], subjective: [], objective: [], assessment: [], plan: [] } as ScribeDraft;
  for (const key of SECTIONS) {
    for (const line of draft[key] ?? []) {
      const text = String(line?.text ?? '').replace(/\s+/g, ' ').trim();
      const quote = String(line?.quote ?? '').replace(/\s+/g, ' ').trim();
      if (!text || text.length > LINE_MAX_CHARS || containsSsn(text) || !quoteSupported(quote, source) || out[key].length >= MAX_LINES_PER_SECTION) { dropped++; continue; }
      out[key].push({ text, quote });
    }
  }
  out.visit_reason = String(draft.visit_reason ?? '').replace(/\s+/g, ' ').trim().slice(0, 140);
  out.open_questions = (draft.open_questions ?? []).map((q) => String(q).replace(/\s+/g, ' ').trim().slice(0, 240)).filter(Boolean).slice(0, MAX_OPEN_QUESTIONS);
  return { draft: out, dropped };
}

export const lineCount = (draft: ScribeDraft) => SECTIONS.reduce((n, k) => n + draft[k].length, 0);

/** Simple per-person limit (resets when the service restarts). */
export function makeRateLimiter(limit = RATE_LIMIT, windowMs = 10 * 60 * 1000) {
  const hits = new Map<string, number[]>();
  return (userId: string, now = Date.now()): boolean => {
    const recent = (hits.get(userId) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= limit) { hits.set(userId, recent); return false; }
    recent.push(now); hits.set(userId, recent);
    return true;
  };
}

/** Requests must be tagged to the organization named in the OpenAI BAA request. */
export function openAiHeaders(key: string, org?: string | null, project?: string | null): Record<string, string> | null {
  if (!key || !org || !/^org-[A-Za-z0-9]+$/.test(org)) return null;
  const headers: Record<string, string> = { Authorization: `Bearer ${key}`, 'OpenAI-Organization': org, 'Content-Type': 'application/json' };
  if (project && /^proj_[A-Za-z0-9]+$/.test(project)) headers['OpenAI-Project'] = project;
  return headers;
}
