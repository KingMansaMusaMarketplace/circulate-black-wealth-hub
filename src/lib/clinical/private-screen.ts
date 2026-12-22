/**
 * Privacy boundary for private 1325 Clinical screens.
 * Outside tools that watch the screen (Sentry, PostHog) stay off there, and
 * real-patient charts never load inside a Lovable preview, which keeps copies
 * of what the screen receives. This only narrows what leaves the browser; it
 * never grants access.
 */

/** Routes wrapped by HealthAccessGate in both routers. */
const GATED_PATHS = ['/health', '/health/app', '/health/training', '/health/baa', '/health/intake'];

type Place = { hostname?: string; pathname?: string; hash?: string; search?: string };

const clean = (path: string) => (path.split(/[?#]/)[0].replace(/\/+$/, '') || '/').toLowerCase();

/** True for an address that opens a private (approval-gated) clinical screen. */
export function isGatedClinicalPlace(place: Place): boolean {
  const host = (place.hostname ?? '').toLowerCase();
  const paths = [clean(place.pathname ?? '/')];
  // The installed app keeps its route after the '#'.
  if (place.hash?.startsWith('#/')) paths.push(clean(place.hash.slice(1)));
  if (paths.some((p) => GATED_PATHS.includes(p))) return true;
  // On the health site, the home address opens the private preview when it carries an access link.
  return host.startsWith('health.') && paths[0] === '/' && new URLSearchParams(place.search ?? '').has('access');
}

let mounted = 0;
let touched = false;
const listeners = new Set<() => void>();

const here = (): Place => (typeof window === 'undefined' ? {} : window.location);

/** True while a private clinical screen is showing. */
export function onPrivateClinicalScreen(): boolean {
  const now = mounted > 0 || isGatedClinicalPlace(here());
  if (now && !touched) enter();
  return now;
}

/** True once a private clinical screen has shown since the page loaded; screen recording stays off after that. */
export function privateClinicalTouched(): boolean {
  onPrivateClinicalScreen();
  return touched;
}

function enter() {
  touched = true;
  listeners.forEach((stop) => { try { stop(); } catch { /* a failed stop must not break the screen */ } });
}

/** Called by the clinical gate while it is on screen; returns the release. */
export function markPrivateClinicalScreen(): () => void {
  mounted += 1;
  if (!touched) enter();
  let released = false;
  return () => { if (!released) { released = true; mounted -= 1; } };
}

/** Runs once when a private clinical screen first shows (immediately if it already has). */
export function whenPrivateClinicalScreenOpens(stop: () => void): void {
  listeners.add(stop);
  if (privateClinicalTouched()) { try { stop(); } catch { /* ignore */ } }
}

/** Test helper. */
export function resetPrivateClinicalScreen(): void { mounted = 0; touched = false; listeners.clear(); }

const PREVIEW_SUFFIXES = ['.lovable.app', '.gpt-eng.com', '.gptengineer.run'];
const LIVE_PREVIEW_SUFFIXES = ['.lovableproject.com', '.lovableproject-dev.com'];

/** True when the app is running inside a Lovable preview rather than the published site or the installed app. */
export function isLovablePreviewHost(hostname: string): boolean {
  const host = (hostname || '').toLowerCase();
  if (LIVE_PREVIEW_SUFFIXES.some((s) => host.endsWith(s))) return true;
  const suffix = PREVIEW_SUFFIXES.find((s) => host.endsWith(s));
  if (!suffix) return false;
  const labels = host.slice(0, -suffix.length).split('.');
  const first = labels[0];
  if (/^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/.test(first)) return labels.length <= 2;
  if (/^project--[0-9a-f-]{36}-dev$/.test(first)) return labels.length === 1;
  if (/^live--[0-9a-f-]{36}(?:-thr[_-][a-z0-9]+)?$/.test(first)) return labels.length === 2;
  return false;
}

export const PREVIEW_REAL_PATIENT_MESSAGE =
  'Real patient charts do not open in the Lovable preview. Open this clinic at health.1325.ai instead.';

/** What the pilot screens may do in this browser, given how many real patients the clinic holds (null = not known). */
export function previewRealPatientDecision(hostname: string, realPatients: number | null): 'open' | 'checking' | 'blocked' {
  if (!isLovablePreviewHost(hostname)) return 'open';
  if (realPatients === null) return 'checking';
  return realPatients > 0 ? 'blocked' : 'open';
}
