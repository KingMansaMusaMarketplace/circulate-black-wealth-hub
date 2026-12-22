import { describe, expect, it } from 'vitest';
import { advancePractice, EMPTY_PRACTICE, practiceSlots } from '@/pages/health/workspace/front-desk-rehearsal';

describe('Voice Front Desk practice rules', () => {
  const slots = practiceSlots(new Date(2026, 11, 22));
  const choosing = advancePractice(EMPTY_PRACTICE, { type: 'start' }, slots);
  it('uses the next Tuesday, not today, and labels the following Wednesday', () => {
    expect(slots[1].label).toContain('Tuesday, Dec 29, 2026');
    expect(slots[3].label).toContain('Wednesday, Dec 30, 2026');
  });
  it('refuses unavailable or unknown slots', () => {
    expect(advancePractice(choosing, { type: 'choose', slotId: 'tue-1000' }, slots)).toEqual(choosing);
    expect(advancePractice(choosing, { type: 'choose', slotId: 'unknown' }, slots)).toEqual(choosing);
  });
  it('requires selection and review before explicit confirmation', () => {
    expect(advancePractice(choosing, { type: 'confirm' }, slots)).toEqual(choosing);
    const reviewed = advancePractice(choosing, { type: 'choose', slotId: 'tue-1030' }, slots);
    expect(reviewed.phase).toBe('review');
    expect(advancePractice(reviewed, { type: 'confirm' }, slots)).toEqual({ phase: 'confirmed', slotId: 'tue-1030' });
  });
  it('changing a confirmed choice requires fresh review and confirmation', () => {
    const changed = advancePractice({ phase: 'confirmed', slotId: 'tue-1030' }, { type: 'change' }, slots);
    expect(changed).toEqual(choosing);
    expect(advancePractice(changed, { type: 'choose', slotId: 'wed-1400' }, slots)).toEqual({ phase: 'review', slotId: 'wed-1400' });
  });
  it('reset clears the practice appointment', () => {
    expect(advancePractice({ phase: 'confirmed', slotId: 'tue-1030' }, { type: 'reset' }, slots)).toEqual(EMPTY_PRACTICE);
  });
});