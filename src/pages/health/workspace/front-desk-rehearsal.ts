export type PracticeSlot = { id: string; label: string; available: boolean };
export function practiceSlots(today: Date): PracticeSlot[] {
  const tuesday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  tuesday.setDate(tuesday.getDate() + ((2 - tuesday.getDay() + 7) % 7 || 7));
  const wednesday = new Date(tuesday); wednesday.setDate(wednesday.getDate() + 1);
  const date = (day: Date) => day.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' });
  return [
    { id: 'tue-1000', label: `${date(tuesday)} · 10:00 AM`, available: false },
    { id: 'tue-1030', label: `${date(tuesday)} · 10:30 AM`, available: true },
    { id: 'tue-1130', label: `${date(tuesday)} · 11:30 AM`, available: true },
    { id: 'wed-1400', label: `${date(wednesday)} · 2:00 PM`, available: true },
  ];
}
export type PracticeState = { phase: 'idle' | 'choosing' | 'review' | 'confirmed'; slotId: string | null };
export const EMPTY_PRACTICE: PracticeState = { phase: 'idle', slotId: null };
export type PracticeAction = { type: 'start' | 'change' | 'confirm' | 'reset' } | { type: 'choose'; slotId: string };
export function advancePractice(state: PracticeState, action: PracticeAction, slots: PracticeSlot[]): PracticeState {
  if (action.type === 'reset') return EMPTY_PRACTICE;
  if (action.type === 'start' && state.phase === 'idle') return { phase: 'choosing', slotId: null };
  if (action.type === 'change' && (state.phase === 'review' || state.phase === 'confirmed')) return { phase: 'choosing', slotId: null };
  if (action.type === 'choose' && state.phase === 'choosing' && slots.some(s => s.id === action.slotId && s.available)) return { phase: 'review', slotId: action.slotId };
  if (action.type === 'confirm' && state.phase === 'review' && slots.some(s => s.id === state.slotId && s.available)) return { ...state, phase: 'confirmed' };
  return state;
}