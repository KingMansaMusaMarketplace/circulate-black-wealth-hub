import { describe, expect, it } from 'vitest';
import { readPreviewGrant } from '@/pages/health/preview-access';

const start = '2026-10-18T17:00:00.000Z';
const grant = (end: string, now = start) => ({ ok: true, name: 'Test visitor', email: 'visitor@example.invalid', server_now: now, viewing_expires_at: end });
describe('single forty-minute visitor viewing', () => {
  it('accepts a server-designated special sixty-minute grant', () => {
    expect(readPreviewGrant({ ...grant('2026-10-18T18:00:00.000Z'), viewing_duration_minutes: 60 })?.remaining).toBe(3600000);
  });
  it('rejects one millisecond beyond the special sixty-minute limit', () => {
    expect(readPreviewGrant({ ...grant('2026-10-18T18:00:00.001Z'), viewing_duration_minutes: 60 })).toBeNull();
  });
  it('does not treat arbitrary durations as a special grant', () => {
    expect(readPreviewGrant({ ...grant('2026-10-18T18:00:00.000Z'), viewing_duration_minutes: 90 })).toBeNull();
  });
  it('accepts exactly forty minutes from server first entry', () => {
    expect(readPreviewGrant(grant('2026-10-18T17:40:00.000Z'))?.remaining).toBe(2400000);
  });
  it('a returning visitor receives only the remaining window', () => {
    expect(readPreviewGrant(grant('2026-10-18T17:40:00.000Z', '2026-10-18T17:39:00.000Z'))?.remaining).toBe(60000);
  });
  it('denies at the exact forty-minute deadline', () => {
    expect(readPreviewGrant(grant('2026-10-18T17:40:00.000Z', '2026-10-18T17:40:00.000Z'))).toBeNull();
  });
  it('rejects even one millisecond beyond forty minutes', () => {
    expect(readPreviewGrant(grant('2026-10-18T17:40:00.001Z'))).toBeNull();
  });
  it('does not accept the former 45-minute window', () => {
    expect(readPreviewGrant(grant('2026-10-18T17:45:00.000Z'))).toBeNull();
  });
  it('cannot open from browser timing alone or an unverified identity', () => {
    expect(readPreviewGrant({ ok: true, name: 'Test', email: 'test@example.invalid', expires_at: '2026-10-25' })).toBeNull();
    expect(readPreviewGrant({ ...grant('2026-10-18T17:05:00.000Z'), ok: false })).toBeNull();
  });
  it('accepts the owner-approved 30-day pilot window and nothing longer', () => {
    const thirty = readPreviewGrant({ ...grant('2026-11-17T17:00:00.000Z'), viewing_duration_minutes: 43200 });
    expect(thirty?.remaining).toBe(30 * 86400000); expect(thirty?.longAccess).toBe(true);
    expect(readPreviewGrant({ ...grant('2026-11-17T17:00:00.001Z'), viewing_duration_minutes: 43200 })).toBeNull();
    expect(readPreviewGrant(grant('2026-11-17T17:00:00.000Z'))).toBeNull();
  });
});