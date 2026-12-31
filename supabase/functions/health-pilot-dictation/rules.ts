// Pure checks for pilot talk-to-type. Mirrors src/lib/clinical/dictation.ts limits.
export const SAMPLE_RATE = 16000;
/** An understood request with no recognized speech is retryable, not a server failure. */
export function transcriptionResult(result: unknown) {
  if (!result || typeof (result as { text?: unknown }).text !== 'string') {
    return { status: 502, body: { error: 'The voice service returned an incomplete response. Please try again.' } };
  }
  const text = (result as { text: string }).text.trim();
  return text
    ? { status: 200, body: { text } }
    : { status: 200, body: { text: '', code: 'no_speech', message: "We didn't catch any words. Check your microphone, then try again or type your text." } };
}
export const MAX_SECONDS = 120;
/** Spoken Ask Kayla questions are short product questions, never dictated cases. */
export const QUESTION_MAX_SECONDS = 30;
export const MIN_SECONDS = 0.5;
export const MAX_BYTES = 44 + (MAX_SECONDS + 1) * SAMPLE_RATE * 2;
/** Recordings per signed-in person per 10 minutes (a 20-minute rehearsal visit uses about 12). */
export const RATE_LIMIT = 40;
export const RATE_WINDOW_MS = 10 * 60 * 1000;

/** 'visit' = one piece of a rehearsal visit conversation for the scribe (same 2-minute limit as a note). */
export type DictationPurpose = 'note' | 'question' | 'visit';
/** Anything other than an exact "question" or "visit" is treated as a visit-note recording. */
export const parsePurpose = (value: unknown): DictationPurpose => value === 'question' ? 'question' : value === 'visit' ? 'visit' : 'note';
/** Note and visit recordings are about a chart, so the server must be told which made-up test patient. */
export const needsTestPatient = (purpose: DictationPurpose) => purpose !== 'question';
/** Only people who may read charts can record a rehearsal visit. */
export const canRecordVisit = (role: unknown) => role === 'owner' || role === 'doctor' || role === 'nurse';
/** True only for a patient row the database says is made up. Missing rows and real patients are refused. */
export const isTestPatient = (row: { is_real?: unknown } | null | undefined) => !!row && row.is_real === false;
export const maxSecondsFor = (purpose: DictationPurpose) => purpose === 'question' ? QUESTION_MAX_SECONDS : MAX_SECONDS;
const tooLong = (purpose: DictationPurpose) => purpose === 'question'
  ? 'That question was too long. Keep each spoken question under 30 seconds.'
  : 'That recording was too long. Keep each recording under 2 minutes.';

/** Accept only the 16 kHz mono 16-bit WAV the pilot screen produces, within the time limits. */
export function checkWav(bytes: Uint8Array, purpose: DictationPurpose = 'note'): { ok: true; seconds: number } | { ok: false; error: string } {
  const limit = maxSecondsFor(purpose);
  if (bytes.length > 44 + (limit + 1) * SAMPLE_RATE * 2) return { ok: false, error: tooLong(purpose) };
  if (bytes.length < 44) return { ok: false, error: "We didn't hear anything. Please record again." };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE' || tag(12) !== 'fmt ' || tag(36) !== 'data'
    || view.getUint16(20, true) !== 1 || view.getUint16(22, true) !== 1
    || view.getUint32(24, true) !== SAMPLE_RATE || view.getUint16(34, true) !== 16) {
    return { ok: false, error: 'This recording format is not supported. Please refresh the page and try again.' };
  }
  const dataBytes = Math.min(view.getUint32(40, true), bytes.length - 44);
  const seconds = dataBytes / (SAMPLE_RATE * 2);
  if (seconds < MIN_SECONDS) return { ok: false, error: "We didn't hear anything. Please record again." };
  if (seconds > limit + 1) return { ok: false, error: tooLong(purpose) };
  return { ok: true, seconds };
}

/** Simple per-person limit (resets when the service restarts). */
export function makeRateLimiter(limit = RATE_LIMIT, windowMs = RATE_WINDOW_MS) {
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
  const headers: Record<string, string> = { Authorization: `Bearer ${key}`, 'OpenAI-Organization': org };
  if (project && /^proj_[A-Za-z0-9]+$/.test(project)) headers['OpenAI-Project'] = project;
  return headers;
}
