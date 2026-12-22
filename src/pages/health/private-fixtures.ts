import { supabase } from '@/integrations/supabase/client';
import { readPreviewPass } from './preview-credentials';
import { SAMPLE_VISITS, isSampleVisits, primeSampleVisits } from './workspace/sample-visits';
import { hasClinicalPack, isClinicalPack, primeClinicalPack } from './workspace/private-store';

let pending: Promise<boolean> | null = null;

/**
 * Fetches the fictional sample material from the server, which answers only a
 * server-verified approved viewing or administrator. Nothing here grants access.
 */
export function loadClinicalFixtures(): Promise<boolean> {
  if (SAMPLE_VISITS.length > 0 && hasClinicalPack()) return Promise.resolve(true);
  pending ??= (async () => {
    const pass = readPreviewPass();
    const { data, error } = await supabase.functions.invoke('health-access', {
      body: { action: 'demo', token: pass?.token, device: pass?.device },
    });
    if (error || !data?.ok || !isSampleVisits(data.visits) || !isClinicalPack(data.fixtures)) return false;
    primeSampleVisits(data.visits);
    primeClinicalPack(data.fixtures);
    return true;
  })().catch(() => false).then((ok) => { pending = null; return ok; });
  return pending;
}

/** Loads a private clinical screen only once its approved sample material has arrived. */
export function privateClinicalPage<T extends { default: React.ComponentType<any> }>(load: () => Promise<T>) {
  return async (): Promise<{ default: React.ComponentType<any> }> =>
    (await loadClinicalFixtures()) ? load() : import('./FixturesUnavailable');
}

type CallAudio = { kayla: string[]; patient: string[] };
let callAudio: Promise<CallAudio | null> | null = null;
const clip = (b64: string) => URL.createObjectURL(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'audio/mpeg' }));
const clips = (v: unknown): v is string[] => Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'string');

/**
 * The sample call recordings are held on the server and arrive only for a
 * server-verified approved viewing or administrator. Null when not available.
 */
export function loadCallAudio(): Promise<CallAudio | null> {
  callAudio ??= (async () => {
    const pass = readPreviewPass();
    const { data, error } = await supabase.functions.invoke('health-access', {
      body: { action: 'demo_audio', token: pass?.token, device: pass?.device },
    });
    if (error || !data?.ok || !clips(data.audio?.kayla) || !clips(data.audio?.patient)) { callAudio = null; return null; }
    return { kayla: data.audio.kayla.map(clip), patient: data.audio.patient.map(clip) };
  })().catch(() => { callAudio = null; return null; });
  return callAudio;
}
