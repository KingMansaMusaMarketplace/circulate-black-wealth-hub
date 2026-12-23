export type PreviewViewer = { name: string; email: string };
// Only a server-issued deadline can open a visitor session.
/** Timer wording: days and hours for a long pilot window, minutes and seconds otherwise. */
export function remainingLabel(ms: number) {
  const seconds = Math.ceil(ms / 1000);
  if (seconds >= 86400) { const d = Math.floor(seconds / 86400); return `${d} day${d === 1 ? '' : 's'} left`; }
  if (seconds >= 3600) { const h = Math.floor(seconds / 3600); return `${h} hour${h === 1 ? '' : 's'} left`; }
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
export function readPreviewGrant(data: unknown) {
  if (!data || typeof data !== 'object') return null;
  const grant = data as Record<string, unknown>;
  if (grant.ok !== true || typeof grant.name !== 'string' || typeof grant.email !== 'string' ||
      typeof grant.viewing_expires_at !== 'string' || typeof grant.server_now !== 'string') return null;
  const remaining = Date.parse(grant.viewing_expires_at) - Date.parse(grant.server_now);
  // 43200 minutes = the owner-approved 30-day international pilot window.
  const longAccess = grant.viewing_duration_minutes === 43200;
  const minutes = longAccess ? 43200 : grant.viewing_duration_minutes === 60 ? 60 : 40;
  if (!Number.isFinite(remaining) || remaining <= 0 || remaining > minutes * 60 * 1000) return null;
  return { viewer: { name: grant.name, email: grant.email }, remaining, expiresAt: Date.parse(grant.viewing_expires_at), longAccess };
}