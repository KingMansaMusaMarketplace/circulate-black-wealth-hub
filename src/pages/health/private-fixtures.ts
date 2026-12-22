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
