import { describe, expect, it } from 'vitest';
import { makePlayTicket, readPlayTicket, videoPermission } from '../../supabase/functions/health-training-video/rules';

describe('approval-only training video', () => {
  it('refuses a doctor without active approval', () => {
    expect(videoPermission('watch', false, null).allowed).toBe(false);
  });
  it('allows an approved viewer only within their remaining viewing time', () => {
    expect(videoPermission('watch', false, { ok: true, remaining_ms: 45000 })).toEqual({ allowed: true, ttl: 45 });
  });
  it('refuses expired viewing', () => {
    expect(videoPermission('watch', false, { ok: true, remaining_ms: 0 }).allowed).toBe(false);
  });
  it('never permits an approved doctor to replace the video', () => {
    expect(videoPermission('upload', false, { ok: true, remaining_ms: 2400000 }).allowed).toBe(false);
  });
  it('permits a server-verified administrator to upload', () => {
    expect(videoPermission('upload', true, null).allowed).toBe(true);
  });
  it('caps playback links at ten minutes even for a longer approval', () => {
    expect(videoPermission('watch', false, { ok: true, remaining_ms: 2400000 }).ttl).toBe(600);
  });
  const id = '11111111-2222-3333-4444-555555555555';
  it('accepts an untouched playback ticket before it expires', async () => {
    const t = await makePlayTicket('secret', { kind: 'guest', subject: id, exp: 2_000_000_000_000 });
    expect(await readPlayTicket('secret', t, 1_900_000_000_000)).toEqual({ kind: 'guest', subject: id, exp: 2_000_000_000_000 });
  });
  it('refuses an expired, altered or foreign playback ticket', async () => {
    const t = await makePlayTicket('secret', { kind: 'guest', subject: id, exp: 2_000_000_000_000 });
    expect(await readPlayTicket('secret', t, 2_000_000_000_001)).toBeNull();
    expect(await readPlayTicket('secret', t.replace(/^g/, 'a'), 1_900_000_000_000)).toBeNull();
    expect(await readPlayTicket('other', t, 1_900_000_000_000)).toBeNull();
    expect(await readPlayTicket('secret', 'nonsense', 1_900_000_000_000)).toBeNull();
  });
});
