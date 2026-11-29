import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { clinicalRequestHeaders } from '../clinical-request';

// Must match supabase/functions/health-stedi-sandbox/rules.ts (the server refuses anything else).
const SCENARIOS: { id: string; label: string }[] = [
  { id: 'aetna-active', label: 'Aetna' }, { id: 'ambetter-active', label: 'Ambetter' }, { id: 'cigna-active', label: 'Cigna' },
  { id: 'humana-active', label: 'Humana' }, { id: 'kaiser-active', label: 'Kaiser Permanente' }, { id: 'medicare-active', label: 'Medicare' },
  { id: 'uhc-active', label: 'UnitedHealthcare' }, { id: 'uhc-inactive', label: 'UnitedHealthcare (ended plan)' },
];
type Summary = { active: boolean | null; planName: string | null; copay: number | null; coinsurancePercent: number | null; deductible: number | null; deductibleLeft: number | null; outOfPocketMax: number | null; errors: string[] };
type Result = { payer: string; checkedAt: string; summary: Summary };
const usd = (n: number | null) => (n === null ? 'Not given' : n.toLocaleString('en-US', { style: 'currency', currency: 'USD' }));

/** Stedi clearinghouse TEST mode — Stedi's own made-up members only; nothing saved, nothing sent to real insurers. */
export default function PilotStediSandbox() {
  const [scenario, setScenario] = useState(SCENARIOS[0].id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Result | null>(null);

  const run = async () => {
    setBusy(true); setError(''); setResult(null);
    const { data, error: err } = await supabase.functions.invoke('health-stedi-sandbox', { body: { scenario }, headers: clinicalRequestHeaders() });
    if (err) {
      let msg = 'The Stedi test clearinghouse is not available right now.';
      try { const j = await (err as { context?: Response }).context?.json(); if (j?.error) msg = j.error; } catch { /* keep default */ }
      setError(msg);
    } else setResult(data as Result);
    setBusy(false);
  };

  const s = result?.summary;
  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><ShieldCheck className="h-4 w-4 text-mansagold" />Live insurance check — Stedi test mode</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">Sends a real electronic insurance check through the Stedi clearinghouse, using Stedi’s own made-up test members. No real insurer is contacted and nothing is saved.</p>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Test insurer" value={scenario} onChange={(e) => setScenario(e.target.value)} className="h-9 rounded-md border border-input bg-background px-2">
            {SCENARIOS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
          <Button variant="outline" disabled={busy} onClick={() => void run()}>{busy ? 'Checking…' : 'Run test check'}</Button>
        </div>
        {error && <p role="alert" className="text-destructive">{error}</p>}
        {result && s && (
          <div className="rounded-md border border-border p-3 space-y-1">
            <p><b>{result.payer}</b>: {s.active === true ? 'Coverage active' : s.active === false ? 'Coverage NOT active' : 'Status unclear'}{s.planName ? ` · ${s.planName}` : ''}</p>
            <p>Office-visit copay: {usd(s.copay)} · Coinsurance: {s.coinsurancePercent === null ? 'Not given' : `${s.coinsurancePercent}%`}</p>
            <p>Deductible: {usd(s.deductible)} · Left to meet: {usd(s.deductibleLeft)} · Out-of-pocket max: {usd(s.outOfPocketMax)}</p>
            {s.errors.length > 0 && <p className="text-destructive">Insurer notes: {s.errors.join('; ')}</p>}
            <p className="text-xs text-muted-foreground">Test answer from Stedi at {new Date(result.checkedAt).toLocaleTimeString()} — sample data, not a real patient.</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
