// Duration is selected only from the protected request row, never from visitor input.
/** International pilot doctors: one owner-chosen 30-day window instead of a single short viewing. */
export const PILOT_ACCESS_DAYS = 30;
export const PILOT_ACCESS_MINUTES = PILOT_ACCESS_DAYS * 24 * 60;
type Row = { viewing_duration_minutes?: number };
export function viewingMinutes(visitor: Row) {
  const m = visitor.viewing_duration_minutes;
  return m === PILOT_ACCESS_MINUTES ? PILOT_ACCESS_MINUTES : m === 60 ? 60 : 40;
}
export const isPilotAccess = (visitor: Row) => viewingMinutes(visitor) === PILOT_ACCESS_MINUTES;
export const viewingLabel = (visitor: Row) => isPilotAccess(visitor) ? `${PILOT_ACCESS_DAYS} days` : `${viewingMinutes(visitor)} minutes`;
/** Only a Pilot Doctor request carries the made-up-test-patients-only promise, so only it may receive 30 days. */
export const mayReceivePilotAccess = (visitor: { request_source?: string | null }) => visitor.request_source === 'pilot';
