// Rehearsal visit scribe (made-up test patients only).
// The browser records a ROLE-PLAYED visit in short pieces, the private
// health-pilot-dictation service turns each piece into words, and the private
// health-pilot-scribe service drafts note lines that each carry the exact words
// that back them up. Nothing is saved until the clinician adds lines to the
// draft note and clicks "Save draft"; nothing is ever signed automatically.
import { NOTE_SECTION_MAX } from './dictation';
import { NOTE_SECTIONS, type NoteSectionKey } from './pilot-visit-notes';

/** Each piece sent for transcription; under the service's 2-minute limit. */
export const SCRIBE_PIECE_SECONDS = 100;
/** Longest rehearsal visit. Recording stops by itself at this point. */
export const SCRIBE_MAX_SECONDS = 20 * 60;
/** Mirrors TRANSCRIPT_MIN_CHARS / TRANSCRIPT_MAX_CHARS on the server. */
export const SCRIBE_MIN_CHARS = 60;
export const SCRIBE_MAX_CHARS = 30000;
export const SCRIBE_REMINDER = 'Rehearsal only. Role-play with a made-up test patient. Do not record real patients or say real names.';
export const SCRIBE_CONSENT = 'Everyone in the room knows this is a recorded rehearsal, and no real patient is present.';

export type ScribeLine = { text: string; quote: string };
export type ScribeDraft = { visit_reason: string; open_questions: string[] } & Record<NoteSectionKey, ScribeLine[]>;

/** Words from each recorded piece, in order, as one conversation. */
export function joinPieces(pieces: readonly (string | null | undefined)[]): string {
  return pieces.map((p) => (p ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean).join(' ');
}

/** Why a conversation can't be drafted yet, or null when it can. */
export function transcriptProblem(transcript: string): string | null {
  if (transcript.length < SCRIBE_MIN_CHARS) return 'Not enough was said to draft a note. Record a longer rehearsal visit.';
  if (transcript.length > SCRIBE_MAX_CHARS) return 'That visit was too long to draft in one go. Keep a rehearsal visit under 20 minutes.';
  return null;
}

export const lineId = (section: NoteSectionKey, index: number) => `${section}:${index}`;

/** Every line starts ticked; the clinician unticks what they don't want. */
export function chosenLines(draft: ScribeDraft, unticked: ReadonlySet<string>): Record<NoteSectionKey, string[]> {
  const out = {} as Record<NoteSectionKey, string[]>;
  for (const s of NOTE_SECTIONS) out[s.key] = (draft[s.key] ?? []).filter((_, i) => !unticked.has(lineId(s.key, i))).map((l) => l.text);
  return out;
}

export const draftLineCount = (draft: ScribeDraft) => NOTE_SECTIONS.reduce((n, s) => n + (draft[s.key]?.length ?? 0), 0);

/**
 * Adds scribe lines under whatever is already in a note section, one per line — never replaces it.
 * Lines that would pass the 5,000-character section limit are left out whole and reported.
 */
export function addScribeLines(existing: string, lines: readonly string[], max = NOTE_SECTION_MAX): { text: string; added: number; leftOut: number } {
  let text = existing.replace(/\s+$/, '');
  let added = 0;
  for (const raw of lines) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line) continue;
    const next = text ? `${text}\n${line}` : line;
    if (next.length > max) continue;
    text = next; added++;
  }
  const wanted = lines.filter((l) => l.trim()).length;
  return { text: added ? text : existing, added, leftOut: wanted - added };
}

/** Plain-English message for a failed scribe request. */
export function scribeErrorMessage(status: number, serverMessage?: string): string {
  if (serverMessage && serverMessage.length <= 200) return serverMessage;
  if (status === 401) return 'Please sign in again, then try the visit scribe.';
  if (status === 403) return 'The visit scribe is only for this pilot clinic’s doctors and nurses, with made-up test patients.';
  if (status === 429) return 'Too many drafts in a short time. Wait a few minutes and try again.';
  return 'The visit scribe is not available right now. You can still type the note.';
}
