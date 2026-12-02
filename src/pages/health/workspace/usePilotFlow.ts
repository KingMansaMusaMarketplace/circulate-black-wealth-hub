import { useCallback, useEffect, useRef, useState } from 'react';
import { db, type Row } from './hc';

/** Bounded pagination, obsolete-response protection and failure clearing for the pilot additions. */
export function usePilotQuery(source: string, args: Row, mode: 'rpc' | 'table' = 'rpc', enabled = true) {
  const key = JSON.stringify(args);
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState('');
  const revision = useRef(0);
  const reload = useCallback(async () => {
    const request = ++revision.current;
    if (!enabled) { setRows([]); setError(''); setLoading(false); return []; }
    setLoading(true); setError('');
    try {
      const all: Row[] = [];
      const parameters: Row = JSON.parse(key);
      for (let offset = 0; offset < 10000; offset += 500) {
        let query = mode === 'rpc' ? db.rpc(source, parameters) : db.from(source).select('*').order('created_at', { ascending: false }).order('id');
        if (mode === 'table') for (const [field, value] of Object.entries(parameters)) query = query.eq(field, value);
        const result = await query.range(offset, offset + 499);
        if (request !== revision.current) return null;
        if (result.error) throw new Error('This list could not be loaded. Check your approved viewing and try again.');
        all.push(...(result.data ?? []));
        if ((result.data?.length ?? 0) < 500) { setRows(all); return all; }
      }
      throw new Error('Too many entries to show safely. Ask clinic staff to narrow this list.');
    } catch (e) {
      if (request === revision.current) { setRows([]); setError(e instanceof Error ? e.message : 'Could not load this list.'); }
      return null;
    } finally { if (request === revision.current) setLoading(false); }
  }, [source, key, mode, enabled]);
  useEffect(() => { setRows([]); void reload(); return () => { ++revision.current; }; }, [reload]);
  return { rows, loading, error, reload };
}

export function usePilotAction() {
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (action: string, args: Row, after: (id: string) => Promise<void>) => {
    if (pending.current) return false;
    pending.current = true; setBusy(true); setError('');
    try {
      const { data, error: failure } = await db.rpc(action, args);
      if (failure) throw new Error(failure.message);
      if (typeof data !== 'string' || !data) throw new Error('The saved result could not be confirmed. Refresh before retrying.');
      await after(data); return true;
    } catch (e) { setError(e instanceof Error ? e.message : 'This change could not be saved.'); return false; }
    finally { pending.current = false; setBusy(false); }
  };
  return { busy, error, run, setError };
}