import { describe, expect, it } from 'vitest';
import {
  SCRIBE_MAX_SECONDS, SCRIBE_PIECE_SECONDS, addScribeLines, chosenLines, draftLineCount, joinPieces, lineId, transcriptProblem, type ScribeDraft,
} from '@/lib/clinical/scribe';
import { DICTATION_MAX_SECONDS } from '@/lib/clinical/dictation';

const draft: ScribeDraft = {
  visit_reason: 'Right knee pain', open_questions: ['Which anti-inflammatory?'],
  subjective: [{ text: 'Right knee pain for two weeks.', quote: 'my right knee has been hurting for about two weeks' }, { text: 'Worried about meniscus.', quote: "I'm worried it's my meniscus" }],
  objective: [{ text: 'Mild swelling.', quote: 'there is mild swelling' }],
  assessment: [], plan: [{ text: 'Return in two weeks.', quote: 'come back in two weeks' }],
};

describe('rehearsal visit scribe', () => {
  it('records in pieces that fit the 2-minute talk-to-type limit and stops at 20 minutes', () => {
    expect(SCRIBE_PIECE_SECONDS).toBeLessThan(DICTATION_MAX_SECONDS);
    expect(SCRIBE_MAX_SECONDS).toBe(1200);
  });

  it('joins the pieces in order and skips silent ones', () => {
    expect(joinPieces(['Good morning. ', null, '', '  What brings\nyou in?'])).toBe('Good morning. What brings you in?');
  });

  it('will not draft from a few words', () => {
    expect(transcriptProblem('hello there')).toMatch(/Not enough/);
    expect(transcriptProblem('x'.repeat(30001))).toMatch(/too long/);
    expect(transcriptProblem('The patient says the right knee has hurt for two weeks when climbing stairs.')).toBeNull();
  });

  it('adds every line unless the clinician unticks it', () => {
    expect(draftLineCount(draft)).toBe(4);
    const all = chosenLines(draft, new Set());
    expect(all.subjective).toHaveLength(2);
    const some = chosenLines(draft, new Set([lineId('subjective', 1), lineId('plan', 0)]));
    expect(some.subjective).toEqual(['Right knee pain for two weeks.']);
    expect(some.plan).toEqual([]);
    expect(some.objective).toEqual(['Mild swelling.']);
  });

  it('adds lines under what the clinician already typed and never replaces it', () => {
    const r = addScribeLines('Typed by the doctor.\n', ['Line one.', '  ', 'Line two.']);
    expect(r.text).toBe('Typed by the doctor.\nLine one.\nLine two.');
    expect(r.added).toBe(2);
    expect(r.leftOut).toBe(0);
    expect(addScribeLines('', ['Only line.']).text).toBe('Only line.');
  });

  it('leaves whole lines out past the 5,000-character limit instead of cutting them', () => {
    const r = addScribeLines('a'.repeat(4990), ['This line is too long to fit.', 'Short.']);
    expect(r.text).toBe(`${'a'.repeat(4990)}\nShort.`);
    expect(r.leftOut).toBe(1);
    const none = addScribeLines('typed', []);
    expect(none.text).toBe('typed');
    expect(none.added).toBe(0);
  });
});
