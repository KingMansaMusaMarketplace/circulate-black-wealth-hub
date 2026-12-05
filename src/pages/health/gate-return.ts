/**
 * Remembers which private clinic screen a visitor was trying to open before
 * requesting access, so the emailed approval link (which always lands on
 * /health) can take them back there on the same device. Only the clinic
 * workspace is remembered; this never grants access — the gate still verifies.
 */
export const GATE_RETURN_KEY = 'hc_gate_return_to';
export const GATE_RETURN_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** Accept only same-site clinic workspace paths such as /health/app?view=pilot. */
export function safeWorkspacePath(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 200) return null;
  if (!/^\/health\/app(?:[/?#]|$)/.test(raw)) return null;
  if (raw.includes('//') || raw.includes('\\')) return null;
  return raw;
}

export function rememberGatedDestination(path: string, storage: Pick<Storage, 'setItem'>, now = Date.now()) {
  const safe = safeWorkspacePath(path);
  if (!safe) return;
  storage.setItem(GATE_RETURN_KEY, JSON.stringify({ path: safe, at: now }));
}

/** Returns the remembered workspace path once, then forgets it. */
export function consumeGatedDestination(storage: Pick<Storage, 'getItem' | 'removeItem'>, now = Date.now()): string | null {
  const raw = storage.getItem(GATE_RETURN_KEY);
  if (!raw) return null;
  storage.removeItem(GATE_RETURN_KEY);
  try {
    const parsed = JSON.parse(raw) as { path?: unknown; at?: unknown };
    if (typeof parsed.at !== 'number' || now - parsed.at > GATE_RETURN_MAX_AGE_MS || parsed.at > now) return null;
    return safeWorkspacePath(parsed.path);
  } catch {
    return null;
  }
}

export type ClinicalLocation = Pick<Location, 'pathname' | 'search' | 'hash'>;

/** HashRouter stores the real app route in the hash on the installed phone app. */
export function clinicalRoute(location: ClinicalLocation) {
  if (location.hash.startsWith('#/')) {
    const route = new URL(location.hash.slice(1), 'https://clinical-route.invalid');
    return { pathname: route.pathname, search: route.search, hash: route.hash, hashBased: true };
  }
  return { pathname: location.pathname, search: location.search, hash: location.hash, hashBased: false };
}

export function clinicalAccessToken(location: ClinicalLocation): string | null {
  return new URLSearchParams(clinicalRoute(location).search).get('access');
}

/** Remove the secret from either browser or HashRouter addresses without leaving the gated route. */
export function sanitizedClinicalHref(location: ClinicalLocation, destination?: string | null): string {
  const route = clinicalRoute(location);
  const params = new URLSearchParams(route.search);
  params.delete('access');
  const atPublicEntry = route.pathname === '/' || route.pathname === '/health';
  const safeDestination = atPublicEntry ? safeWorkspacePath(destination) : null;
  const pathname = safeDestination || (route.pathname === '/' ? '/health' : route.pathname);
  const search = safeDestination ? new URL(safeDestination, 'https://clinical-route.invalid').search : params.toString() ? `?${params}` : '';
  const path = safeDestination ? new URL(safeDestination, 'https://clinical-route.invalid').pathname : pathname;
  const suffix = `${path}${search}`;
  if (route.hashBased) return `#${suffix}`;
  return `${suffix}${route.hashBased ? '' : route.hash}`;
}

/** In the installed app, internal links must stay inside HashRouter. */
export function clinicalInternalHref(path: string, hashBased: boolean): string {
  return hashBased ? `#${path}` : path;
}
