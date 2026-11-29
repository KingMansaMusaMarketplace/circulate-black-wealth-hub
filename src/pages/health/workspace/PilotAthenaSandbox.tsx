import React, { useState } from 'react';
import { PlugZap, Search } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { clinicalRequestHeaders } from '../clinical-request';
import { activeConditions, activeMedicines, allergyNames, boostInsights, latestCreatinine, patientSummary } from '@/lib/clinical/boost-smart';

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
export default function PilotAthenaSandbox({ onChart }: { onChart: (c: AthenaChart) => void }) {
  const [family, setFamily] = useState('Doe');
  const [results, setResults] = useState<Res[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const search = async () => {
    setBusy(true); setError(''); setResults(null);
    try { setResults((await call({ action: 'search', family })).patients ?? []); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const open = async (id: string) => {
    setBusy(true); setError('');
    try {
      const { patient, resources } = await call({ action: 'chart', patientId: id });
      const s = patientSummary(patient);
      const conditions = [...new Set(activeConditions(resources))];
      const medicines = activeMedicines(resources);
      const allergies = [...new Set(allergyNames(resources))];
      const creatinine = latestCreatinine(resources);
      onChart({ ...s, source: 'athenahealth test sandbox', conditions, medicines, allergies, creatinine, insights: boostInsights({ birthDate: s.birthDate, gender: s.gender, medicines, allergies, creatinine }) });
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><PlugZap className="h-4 w-4 text-mansagold" />athenahealth test sandbox (practice 195900)</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">Reads made-up test patients from athenahealth’s Preview sandbox only. Read-only: nothing is saved in 1325 and nothing is sent back.</p>
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void search(); }}>
          <Input aria-label="Test patient last name" value={family} onChange={(e) => setFamily(e.target.value)} maxLength={40} className="max-w-xs" />
          <Button type="submit" variant="outline" disabled={busy}><Search className="mr-1 h-4 w-4" />{busy ? 'Looking…' : 'Find test patients'}</Button>
        </form>
        {error && <p role="alert" className="text-destructive">{error}</p>}
        {results && (results.length === 0 ? <p className="text-muted-foreground">No test patients with that last name.</p> :
          <ul className="divide-y divide-border rounded-md border border-border">{results.map((p) => { const s = patientSummary(p); return (
            <li key={p.id} className="flex items-center justify-between gap-2 p-2"><span>{s.name} <span className="text-muted-foreground">· born {s.birthDate ?? 'unknown'}</span></span>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void open(p.id)}>Open chart</Button></li>); })}</ul>)}
      </CardContent>
    </Card>
  );
}
