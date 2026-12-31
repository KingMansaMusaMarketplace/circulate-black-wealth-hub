import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { MAX_SECONDS, QUESTION_MAX_SECONDS, SAMPLE_RATE, canRecordVisit, checkWav, isTestPatient, makeRateLimiter, needsTestPatient, openAiHeaders, parsePurpose, transcriptionResult } from './rules.ts';

Deno.test('empty recognized speech is a normal retryable outcome, without inventing words', () => {
  const result = transcriptionResult({ text: '   ' });
  assertEquals(result.status, 200);
  assertEquals(result.body.text, '');
  assertEquals(result.body.code, 'no_speech');
});
Deno.test('valid speech is trimmed and malformed service responses remain failures', () => {
  assertEquals(transcriptionResult({ text: ' Open Doctor Day ' }), { status: 200, body: { text: 'Open Doctor Day' } });
  assertEquals(transcriptionResult(null).status, 502);
  assertEquals(transcriptionResult({}).status, 502);
});

function wav(seconds: number, rate = SAMPLE_RATE): Uint8Array {
  const samples = Math.round(seconds * rate);
  const bytes = new Uint8Array(44 + samples * 2);
  const v = new DataView(bytes.buffer);
  const tag = (o: number, s: string) => { for (let i = 0; i < 4; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  tag(0, 'RIFF'); v.setUint32(4, 36 + samples * 2, true); tag(8, 'WAVE'); tag(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); tag(36, 'data'); v.setUint32(40, samples * 2, true);
  return bytes;
}

Deno.test('accepts a 10-second and a full 2-minute recording', () => {
  assertEquals(checkWav(wav(10)).ok, true);
  assertEquals(checkWav(wav(MAX_SECONDS)).ok, true);
});
Deno.test('rejects recordings over 2 minutes', () => {
  assertEquals(checkWav(wav(MAX_SECONDS + 5)).ok, false);
});
Deno.test('rejects empty recordings and other formats', () => {
  assertEquals(checkWav(wav(0.2)).ok, false);
  assertEquals(checkWav(wav(5, 48000)).ok, false);
  assertEquals(checkWav(new TextEncoder().encode('not audio at all, just some words here........')).ok, false);
});
Deno.test('limits each person to 40 recordings per 10 minutes', () => {
  const allow = makeRateLimiter();
  for (let i = 0; i < 40; i++) assertEquals(allow('doc', 1000 + i), true);
  assertEquals(allow('doc', 2000), false);
  assertEquals(allow('other-doc', 2000), true);
  assertEquals(allow('doc', 1000 + 10 * 60 * 1000 + 1), true);
});
Deno.test('refuses to call OpenAI without the BAA organization ID', () => {
  assertEquals(openAiHeaders('k', null), null);
  assertEquals(openAiHeaders('k', 'org_wrongformat'), null);
  assertEquals(openAiHeaders('k', 'org-czqhan7Np7MxI9Hh6CXcd4ei', 'proj_abc')?.['OpenAI-Organization'], 'org-czqhan7Np7MxI9Hh6CXcd4ei');
});

Deno.test('spoken Ask Kayla questions are limited to 30 seconds; notes keep 2 minutes', () => {
  assertEquals(QUESTION_MAX_SECONDS, 30);
  assertEquals(checkWav(wav(25), 'question').ok, true);
  assertEquals(checkWav(wav(40), 'question').ok, false);
  assertEquals(checkWav(wav(40), 'note').ok, true);
});
Deno.test('only an exact "question" purpose gets the question limit', () => {
  assertEquals(parsePurpose('question'), 'question');
  assertEquals(parsePurpose('QUESTION'), 'note');
  assertEquals(parsePurpose(null), 'note');
});

Deno.test('note and visit recordings need a made-up test patient; questions do not', () => {
  assertEquals(parsePurpose('visit'), 'visit');
  assertEquals(needsTestPatient('note'), true);
  assertEquals(needsTestPatient('visit'), true);
  assertEquals(needsTestPatient('question'), false);
  assertEquals(isTestPatient({ is_real: false }), true);
  assertEquals(isTestPatient({ is_real: true }), false);
  assertEquals(isTestPatient(null), false);
  assertEquals(isTestPatient({}), false);
});
Deno.test('only owner, doctor or nurse can record a rehearsal visit', () => {
  assertEquals(canRecordVisit('owner'), true);
  assertEquals(canRecordVisit('doctor'), true);
  assertEquals(canRecordVisit('nurse'), true);
  assertEquals(canRecordVisit('front_desk'), false);
  assertEquals(canRecordVisit('biller'), false);
});
