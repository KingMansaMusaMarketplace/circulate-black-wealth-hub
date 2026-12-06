import React, { useEffect, useRef, useState } from 'react';
import { ClipboardList, Loader2, Search, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { clinicalRequestHeaders } from '../clinical-request';
import { activeConditions, activeMedicines, allergyNames, boostInsights, latestCreatinine, patientSummary } from '@/lib/clinical/boost-smart';
import { buildAthenaBriefing, type AthenaAvailability, type SourceResource } from '@/lib/clinical/athena-copilot';
import AthenaBriefing from './AthenaBriefing';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Res = Record<string, any>;
export type AthenaChart = ReturnType<typeof patientSummary> & { source: string; conditions: string[]; medicines: string[]; allergies: string[]; creatinine: ReturnType<typeof latestCreatinine>; insights: ReturnType<typeof boostInsights> };

async function call(body: Record<string, string>) {
  const { data, error } = await supabase.functions.invoke('health-athena-sandbox', { body, headers: clinicalRequestHeaders() });
  if (error) {
    let msg = 'The athenahealth test sandbox is not available right now.';
    try { const j = await (error as { context?: Response }).context?.json(); if (j?.error) msg = j.error; } catch { /* keep default */ }
    throw new Error(msg);
  }
  return data as Res;
}

/** athenahealth Preview sandbox, test practice 195900 — read-only, made-up patients, nothing saved. */
export default function PilotAthenaSandbox({ onChart, onClear }: { onChart: (c: AthenaChart) => void; onClear: () => void }) {
  const [family, setFamily] = useState('Doe');
  const [results, setResults] = useState<Res[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<{ name: string; patientId: string; loadedAt: string; briefing: ReturnType<typeof buildAthenaBriefing> } | null>(null);
  const request = useRef(0);
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => {
      request.current += 1; setSelected(null); setResults(null); setBusy(false); setError(''); onClear();
    });
    return () => { request.current += 1; subscription.unsubscribe(); };
  }, []);
  const clear = () => { request.current += 1; setSelected(null); setResults(null); setError(''); setBusy(false); onClear(); };

  const search = async () => {
    const current = ++request.current;
    setBusy(true); setError(''); setResults(null); setSelected(null); onClear();
    try {
      const data = await call({ action: 'search', family });
      if (request.current === current) setResults(Array.isArray(data.patients) ? data.patients : []);
    } catch (e) { if (request.current === current) setError(e instanceof Error ? e.message : 'The search could not be completed.'); }
    finally { if (request.current === current) setBusy(false); }
  };
  const open = async (id: string) => {
    const current = ++request.current;
    setBusy(true); setError(''); setSelected(null); onClear();
    try {
      const data = await call({ action: 'chart', patientId: id });
      if (request.current !== current) return;
      const { patient } = data;
      if (!patient || patient.resourceType !== 'Patient' || patient.id !== id) throw new Error('The sandbox returned a different patient. No briefing was opened.');
      const resources: SourceResource[] = Array.isArray(data.resources) ? data.resources : [];
      const s = patientSummary(patient);
      setSelected({ name: s.name, patientId: id, loadedAt: new Date().toLocaleString(), briefing: buildAthenaBriefing(resources, data.availability as AthenaAvailability | undefined) });
      const conditions = [...new Set(activeConditions(resources))];
      const medicines = activeMedicines(resources);
      const allergies = [...new Set(allergyNames(resources))];
      const creatinine = latestCreatinine(resources);
      onChart({ ...s, source: 'athenahealth test sandbox', conditions, medicines, allergies, creatinine, insights: boostInsights({ birthDate: s.birthDate, gender: s.gender, medicines, allergies, creatinine }) });
    } catch (e) { if (request.current === current) setError(e instanceof Error ? e.message : 'The chart could not be opened.'); }
    finally { if (request.current === current) setBusy(false); }
  };

  return (
    <section aria-label="athenahealth co-pilot studio" className="space-y-5 border-y border-border py-6">
      <header className="flex flex-wrap items-start justify-between gap-3"><div className="space-y-1"><h2 className="flex items-center gap-2 text-xl font-semibold"><ClipboardList className="h-5 w-5 text-mansagold" />athenahealth Co-Pilot Studio</h2><p className="text-sm text-muted-foreground">1325 Clinical EMR / EHR · Private preview · sample data only</p></div><Badge variant="outline">Practice 195900 · read-only</Badge></header>
      <div className="grid min-w-0 gap-6 lg:grid-cols-2">
      <div className="min-w-0 space-y-3 text-sm">
        <h3 className="font-semibold">Test patient lookup</h3>
        <p className="text-muted-foreground">athenahealth Preview records only · no chart import or write-back.</p>
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void search(); }}>
          <Input aria-label="Test patient last name" value={family} onChange={(e) => { clear(); setFamily(e.target.value); }} maxLength={40} className="min-w-0 max-w-xs" />
          <Button type="submit" variant="outline" disabled={busy || family.trim().length < 2}>{busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Search className="mr-1 h-4 w-4" />}{busy ? 'Reading…' : 'Find test patients'}</Button>
          {(selected || results) && <Button type="button" variant="ghost" aria-label="Clear sandbox records" onClick={clear}><X className="h-4 w-4" /></Button>}
        </form>
        {error && <p role="alert" className="text-destructive">{error}</p>}
        {results && (results.length === 0 ? <p className="text-muted-foreground">No test patients with that last name.</p> :
          <ul className="divide-y divide-border rounded-md border border-border">{results.map((p) => { const s = patientSummary(p); return (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 p-3"><span className="min-w-0 break-words">{s.name} <span className="text-muted-foreground">· born {s.birthDate ?? 'unknown'}</span></span>
              <Button size="sm" variant="outline" disabled={busy || typeof p.id !== 'string'} onClick={() => void open(p.id)}>Open briefing</Button></li>); })}</ul>)}
        <p className="text-xs text-muted-foreground">Conditions, medication orders, allergies, the existing creatinine lookup, up to 20 completed past visits and up to 20 clinical-note titles. Other laboratory tests, appointments and later result pages are not retrieved; note contents are not opened, returned or displayed.</p>
      </div>
      {selected ? <AthenaBriefing {...selected} /> : <div className="flex min-h-48 items-center justify-center border-t border-border py-8 text-sm text-muted-foreground lg:border-l lg:border-t-0 lg:pl-6" aria-live="polite">{busy ? 'Reading sandbox evidence…' : 'No test patient selected'}</div>}
      </div>
    </section>
  );
}
