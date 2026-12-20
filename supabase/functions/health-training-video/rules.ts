export const TRAINING_BUCKET = 'clinical-training';
export const TRAINING_PATH = 'pilot/clinical-captioned.mp4';
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

export function videoPermission(action: unknown, admin: boolean, grant: { ok?: boolean; remaining_ms?: number; viewing_expires_at?: string } | null, now = Date.now()) {
  if (action !== 'watch' && action !== 'upload') return { allowed: false, ttl: 0 };
  if (admin) return { allowed: true, ttl: 600 };
  if (action === 'upload' || grant?.ok !== true) return { allowed: false, ttl: 0 };
  const remaining = grant.viewing_expires_at ? Date.parse(grant.viewing_expires_at) - now : grant.remaining_ms;
  if (typeof remaining !== 'number' || !Number.isFinite(remaining) || remaining < 1000) return { allowed: false, ttl: 0 };
  return { allowed: true, ttl: Math.min(600, Math.floor(remaining / 1000)) };
}

// Playback tickets: the player's address points back at this function, which rechecks access on
// every request and only then hands out a storage link that lives for PLAY_LINK_SECONDS.
export const PLAY_LINK_SECONDS = 60;
export type PlayTicket = { kind: 'admin' | 'guest'; subject: string; exp: number };

const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes)).map(b => b.toString(16).padStart(2, '0')).join('');
async function sign(secret: string, text: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(`hc-video-ticket:${secret}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
}

export async function makePlayTicket(secret: string, ticket: PlayTicket) {
  const body = `${ticket.kind === 'admin' ? 'a' : 'g'}.${ticket.subject}.${Math.floor(ticket.exp)}`;
  return `${body}.${await sign(secret, body)}`;
}

export async function readPlayTicket(secret: string, value: unknown, now = Date.now()): Promise<PlayTicket | null> {
  if (!secret || typeof value !== 'string' || value.length > 200) return null;
  const match = /^([ag])\.([0-9a-f-]{36})\.(\d{10,13})\.([0-9a-f]{64})$/.exec(value);
  if (!match) return null;
  const expected = await sign(secret, `${match[1]}.${match[2]}.${match[3]}`);
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ match[4].charCodeAt(i);
  if (diff !== 0) return null;
  const exp = Number(match[3]);
  if (!Number.isFinite(exp) || exp <= now) return null;
  return { kind: match[1] === 'a' ? 'admin' : 'guest', subject: match[2], exp };
}
