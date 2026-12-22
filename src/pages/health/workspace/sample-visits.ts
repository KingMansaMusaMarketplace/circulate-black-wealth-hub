// The fictional visit transcripts live only on the server (supabase/functions/health-kayla-notes/sample-visits.ts).
// They are sent after the approval check and placed here by primeSampleVisits; the app itself carries none of the wording.
export type SampleVisit = { id: string; title: string; lines: readonly string[] };
export const SAMPLE_VISITS: SampleVisit[] = [];

export function isSampleVisits(value: unknown): value is SampleVisit[] {
  return Array.isArray(value) && value.length > 0 && value.every(v => v && typeof v.id === 'string' && typeof v.title === 'string'
    && Array.isArray(v.lines) && v.lines.length > 0 && v.lines.every((line: unknown) => typeof line === 'string'));
}

/** Fills the shared list in place so screens that already hold a reference see the approved content. */
export function primeSampleVisits(visits: readonly SampleVisit[]) {
  if (!isSampleVisits(visits)) throw new Error('Approved sample visits are not available');
  SAMPLE_VISITS.length = 0;
  SAMPLE_VISITS.push(...visits.map(v => ({ id: v.id, title: v.title, lines: [...v.lines] })));
}

/** Short fingerprint of one transcript line: lets a screen confirm its source is unchanged without carrying the wording. */
export function lineSum(text: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** The made-up patient name is the part of the visit title after the dash. */
export const visitPatient = (id: string) => SAMPLE_VISITS.find(v => v.id === id)?.title.split(' — ')[1] ?? 'Sample patient';

export type NoteItem = { text: string; lines: number[] };
export type VisitNote = { subjective: NoteItem[]; objective: NoteItem[]; assessment: NoteItem[]; plan: NoteItem[]; flags: NoteItem[] };

export const findVisit = (id: string) => SAMPLE_VISITS.find((v) => v.id === id) ?? null;

/** Every item must cite at least one real transcript line. Throws on any invented or missing citation. */
export function validateNoteLines(note: VisitNote, source: number | readonly string[]) {
  const lineCount = typeof source === 'number' ? source : source.length;
  for (const key of ['subjective', 'objective', 'assessment', 'plan', 'flags'] as const) {
    for (const item of note[key]) {
      if (item.lines.length === 0) throw new Error(`Uncited ${key} item`);
      for (const n of item.lines) if (!Number.isInteger(n) || n < 1 || n > lineCount) throw new Error(`Line ${n} does not exist`);
      if (typeof source !== 'number' && item.text !== item.lines.map(n => source[n - 1]).join(' ')) throw new Error('Unsupported assertion: only verbatim cited transcript excerpts may be saved');
    }
  }
  if (!note.subjective.length || !note.plan.length) throw new Error('Note is missing required sections');
}

export const canSign = (role: string) => role === 'owner' || role === 'doctor';
