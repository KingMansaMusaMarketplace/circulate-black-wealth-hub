import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { canDraftVisit, checkTranscript, isTestPatient, keepSupported, makeRateLimiter, openAiHeaders, type ScribeDraft } from './rules.ts';

const TALK = 'Good morning. What brings you in today? My right knee has been hurting for about two weeks, mostly when I climb stairs. Let me take a look. There is mild swelling and it is tender along the inside of the joint. This looks like a strain. Rest it, use ice, and come back in two weeks.';
const draft = (over: Partial<ScribeDraft> = {}): ScribeDraft => ({ visit_reason: 'Right knee pain', open_questions: [], subjective: [], objective: [], assessment: [], plan: [], ...over });

Deno.test('keeps a line whose quote was really said, ignoring capitals and punctuation', () => {
  const r = keepSupported(draft({ subjective: [{ text: 'Right knee pain for two weeks.', quote: 'my right knee has been hurting for about two weeks' }] }), TALK);
  assertEquals(r.draft.subjective.length, 1);
  assertEquals(r.dropped, 0);
});
Deno.test('drops a line whose quote was never said', () => {
  const r = keepSupported(draft({ plan: [{ text: 'Start ibuprofen 600 mg.', quote: 'take ibuprofen six hundred milligrams' }, { text: 'Return in two weeks.', quote: 'come back in two weeks' }] }), TALK);
  assertEquals(r.draft.plan.map((l) => l.text), ['Return in two weeks.']);
  assertEquals(r.dropped, 1);
});
Deno.test('drops lines with no quote or a one-word quote', () => {
  const r = keepSupported(draft({ assessment: [{ text: 'Knee strain.', quote: '' }, { text: 'Strain.', quote: 'strain' }] }), TALK);
  assertEquals(r.draft.assessment.length, 0);
  assertEquals(r.dropped, 2);
});
Deno.test('refuses short, oversized and Social Security number transcripts', () => {
  assertEquals(checkTranscript('hello there').ok, false);
  assertEquals(checkTranscript('word '.repeat(7000)).ok, false);
  assertEquals(checkTranscript(`${TALK} My social is 123-45-6789.`).ok, false);
  assertEquals(checkTranscript(TALK).ok, true);
  assertEquals(checkTranscript(42).ok, false);
});
Deno.test('only made-up test patients and chart-reading roles are allowed', () => {
  assertEquals(isTestPatient({ is_real: false }), true);
  assertEquals(isTestPatient({ is_real: true }), false);
  assertEquals(isTestPatient(null), false);
  assertEquals(canDraftVisit('doctor'), true);
  assertEquals(canDraftVisit('biller'), false);
});
Deno.test('limits each person to 10 drafts per 10 minutes and needs the BAA organization', () => {
  const allow = makeRateLimiter();
  for (let i = 0; i < 10; i++) assertEquals(allow('doc', 1000 + i), true);
  assertEquals(allow('doc', 2000), false);
  assertEquals(openAiHeaders('sk-test', null), null);
  assertEquals(openAiHeaders('sk-test', 'org-abc123')?.['OpenAI-Organization'], 'org-abc123');
});
