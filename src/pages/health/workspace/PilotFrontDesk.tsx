import React, { useMemo, useRef, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';
import { AlertTriangle, Calculator, ClipboardCheck, ShieldCheck } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { dollarsToCents, formatCents } from '@/lib/clinical/practice-billing';
import {
  ELIGIBILITY_METHODS, ESTIMATE_NOTICE, PRIOR_AUTH_LABELS, costEstimate, eligibilityStale, nextPriorAuthSteps, priorAuthAlerts,
  validateEligibility, validatePriorAuth, type EligibilityMethod, type PriorAuthStatus,
} from '@/lib/clinical/rcm-front';
import { db, Row, useRows } from './hc';
import DataLoadErrors from './DataLoadErrors';

type Props = { clinicId: string; patients: Row[]; patientName: (id: string) => string };
const sel = 'h-10 w-full rounded-md border bg-background px-2 text-sm';
const fmt = (d?: string | null) => (d ? format(parseISO(d), 'MMM d, yyyy') : '—');
const optCents = (v: string) => (v.trim() ? dollarsToCents(v) : null);
const testPatients = (ps: Row[]) => ps.filter((p) => !p.is_real);

function useSave() {
  const busy = useRef(false); const [saving, setSaving] = useState(false); const [error, setError] = useState('');
  const run = async (fn: () => PromiseLike<{ data: unknown; error: { message: string } | null }>, ok: string, after: () => unknown) => {
    if (busy.current) return; busy.current = true; setSaving(true); setError('');
    try { const { data, error: e } = await fn(); if (e) throw new Error(e.message); if (!data || (Array.isArray(data) && !data.length)) throw new Error('The change could not be confirmed. Refresh and try again.'); toast.success(ok); await after(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not save.'); } finally { busy.current = false; setSaving(false); }
  };
  return { saving, error, setError, run };
}

/** Before-the-visit billing: insurance checks, prior authorizations and patient cost estimates. */
export default function PilotFrontDesk(p: Props) {
  return <div className="space-y-4"><InsuranceChecks {...p} /><PriorAuths {...p} /><CostEstimate {...p} /></div>;
}

function InsuranceChecks({ clinicId, patients, patientName }: Props) {
  const rows = useRows('hc_pilot_eligibility_checks', clinicId, { order: 'created_at', asc: false });
  const tp = testPatients(patients);
  const [pid, setPid] = useState(''); const [method, setMethod] = useState<EligibilityMethod>('phone'); const [active, setActive] = useState('yes');
  const [copay, setCopay] = useState(''); const [ded, setDed] = useState(''); const [ref, setRef] = useState(''); const [payer, setPayer] = useState('');
  const s = useSave(); const now = new Date();
  const pick = (id: string) => { setPid(id); setPayer(patients.find((x) => x.id === id)?.insurance_company ?? ''); };
  const save = () => {
    if (!pid) { s.setError('Choose a test patient.'); return; }
    const input = { payer_name: payer.trim(), method, copay_cents: optCents(copay), deductible_left_cents: optCents(ded), reference: ref.trim() };
    if ((copay.trim() && input.copay_cents === null) || (ded.trim() && input.deductible_left_cents === null)) { s.setError('Enter amounts like 25.00.'); return; }
    const v = validateEligibility(input); if (v) { s.setError(v); return; }
    void s.run(async () => db.from('hc_pilot_eligibility_checks').insert({ ...input, reference: input.reference || null, clinic_id: clinicId, patient_id: pid, plan_active: active === 'yes', created_by: (await db.auth.getUser()).data?.user?.id }).select('id'),
      'Insurance check recorded', () => { setCopay(''); setDed(''); setRef(''); return rows.reload(); });
  };
  return (
    <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><ShieldCheck className="h-4 w-4" />Insurance checks</CardTitle>
      <p className="text-xs text-muted-foreground">Record coverage your staff confirmed by phone or the insurer’s website. Automatic checks need a clearinghouse contract — not connected in the pilot.</p></CardHeader>
      <CardContent className="space-y-3">
        <DataLoadErrors sources={[rows]} />
        <div className="grid items-end gap-2 sm:grid-cols-4">
          <div className="space-y-1"><Label htmlFor="el-p">Test patient</Label><select id="el-p" className={sel} value={pid} onChange={(e) => pick(e.target.value)}><option value="">Choose…</option>{tp.map((x) => <option key={x.id} value={x.id}>{patientName(x.id)}</option>)}</select></div>
          <div className="space-y-1"><Label htmlFor="el-payer">Payer</Label><Input id="el-payer" maxLength={120} value={payer} onChange={(e) => setPayer(e.target.value)} placeholder="Aetna" /></div>
          <div className="space-y-1"><Label htmlFor="el-m">How checked</Label><select id="el-m" className={sel} value={method} onChange={(e) => setMethod(e.target.value as EligibilityMethod)}>{Object.entries(ELIGIBILITY_METHODS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          <div className="space-y-1"><Label htmlFor="el-a">Plan active?</Label><select id="el-a" className={sel} value={active} onChange={(e) => setActive(e.target.value)}><option value="yes">Yes</option><option value="no">No</option></select></div>
          <div className="space-y-1"><Label htmlFor="el-c">Copay ($)</Label><Input id="el-c" inputMode="decimal" value={copay} onChange={(e) => setCopay(e.target.value)} placeholder="25.00" /></div>
          <div className="space-y-1"><Label htmlFor="el-d">Deductible left ($)</Label><Input id="el-d" inputMode="decimal" value={ded} onChange={(e) => setDed(e.target.value)} placeholder="500.00" /></div>
          <div className="space-y-1"><Label htmlFor="el-r">Reference #</Label><Input id="el-r" maxLength={60} value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Call ref 8841" /></div>
          <Button disabled={s.saving} onClick={save}>{s.saving ? 'Saving…' : 'Record check'}</Button>
        </div>
        {s.error && <p role="alert" className="text-sm text-destructive">{s.error}</p>}
        {rows.rows.slice(0, 10).map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
            <b>{patientName(r.patient_id)}</b> · {r.payer_name} · <Badge variant={r.plan_active ? 'default' : 'destructive'}>{r.plan_active ? 'Active' : 'Not active'}</Badge>
            <span className="text-muted-foreground">copay {r.copay_cents === null ? '—' : formatCents(r.copay_cents)} · deductible left {r.deductible_left_cents === null ? '—' : formatCents(r.deductible_left_cents)} · {format(new Date(r.created_at), 'MMM d')}</span>
            {eligibilityStale(r.created_at, now) && <Badge variant="outline">Over 30 days — check again</Badge>}
          </div>
        ))}
      </CardContent></Card>
  );
}

function PriorAuths({ clinicId, patients, patientName }: Props) {
  const rows = useRows('hc_pilot_prior_auths', clinicId, { order: 'created_at', asc: false });
  const tp = testPatients(patients);
  const [pid, setPid] = useState(''); const [payer, setPayer] = useState(''); const [service, setService] = useState(''); const [code, setCode] = useState(''); const [needed, setNeeded] = useState('');
  const [openId, setOpenId] = useState<string | null>(null); const [authNo, setAuthNo] = useState(''); const [through, setThrough] = useState('');
  const s = useSave();
  const alerts = useMemo(() => new Map(priorAuthAlerts(rows.rows as never[], new Date()).map((a) => [a.id, a])), [rows.rows]);
  const add = () => {
    if (!pid) { s.setError('Choose a test patient.'); return; }
    const v = validatePriorAuth({ payer_name: payer, service, code, status: 'requested' }); if (v) { s.setError(v); return; }
    void s.run(async () => db.from('hc_pilot_prior_auths').insert({ clinic_id: clinicId, patient_id: pid, payer_name: payer.trim(), service: service.trim(), code: code.trim().toUpperCase() || null, needed_by: needed || null, created_by: (await db.auth.getUser()).data?.user?.id }).select('id'),
      'Prior authorization request added', () => { setService(''); setCode(''); setNeeded(''); return rows.reload(); });
  };
  const move = (r: Row, status: PriorAuthStatus) => {
    const patch: Row = { status };
    if (status === 'approved') { const v = validatePriorAuth({ payer_name: r.payer_name, service: r.service, status, auth_number: authNo }); if (v) { s.setError(v); return; } patch.auth_number = authNo.trim(); patch.valid_through = through || null; }
    void s.run(() => db.from('hc_pilot_prior_auths').update(patch).eq('id', r.id).eq('status', r.status).select('id'), `Marked ${PRIOR_AUTH_LABELS[status].toLowerCase()}`, () => { setOpenId(null); setAuthNo(''); setThrough(''); return rows.reload(); });
  };
  const alertText = (a?: { kind: string; days: number }) => !a ? null : a.kind === 'overdue' ? `Answer ${a.days} day(s) overdue` : a.kind === 'due' ? `Answer needed in ${a.days} day(s)` : a.kind === 'ended' ? `Approval ended ${a.days} day(s) ago` : `Approval ends in ${a.days} day(s)`;
  return (
    <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><ClipboardCheck className="h-4 w-4" />Prior authorizations</CardTitle>
      <p className="text-xs text-muted-foreground">Track services the insurer must approve first. Staff request approval through the insurer; this list records the answer.</p></CardHeader>
      <CardContent className="space-y-3">
        <DataLoadErrors sources={[rows]} />
        <div className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_1.4fr_7rem_10rem_auto]">
          <div className="space-y-1"><Label htmlFor="pa-p">Test patient</Label><select id="pa-p" className={sel} value={pid} onChange={(e) => { setPid(e.target.value); setPayer(patients.find((x) => x.id === e.target.value)?.insurance_company ?? ''); }}><option value="">Choose…</option>{tp.map((x) => <option key={x.id} value={x.id}>{patientName(x.id)}</option>)}</select></div>
          <div className="space-y-1"><Label htmlFor="pa-payer">Payer</Label><Input id="pa-payer" maxLength={120} value={payer} onChange={(e) => setPayer(e.target.value)} /></div>
          <div className="space-y-1"><Label htmlFor="pa-s">Service</Label><Input id="pa-s" maxLength={200} value={service} onChange={(e) => setService(e.target.value)} placeholder="MRI right knee" /></div>
          <div className="space-y-1"><Label htmlFor="pa-c">Code</Label><Input id="pa-c" maxLength={10} className="uppercase" value={code} onChange={(e) => setCode(e.target.value)} placeholder="73721" /></div>
          <div className="space-y-1"><Label htmlFor="pa-n">Answer needed by</Label><Input id="pa-n" type="date" value={needed} onChange={(e) => setNeeded(e.target.value)} /></div>
          <Button disabled={s.saving} onClick={add}>Add request</Button>
        </div>
        {s.error && <p role="alert" className="text-sm text-destructive">{s.error}</p>}
        {rows.rows.length === 0 && !rows.loading && <p className="text-sm text-muted-foreground">No prior authorization requests yet.</p>}
        {rows.rows.map((r) => {
          const a = alerts.get(r.id);
          return (
            <div key={r.id} className="space-y-2 rounded-md border p-2 text-sm">
              <div className="flex flex-wrap items-center gap-2"><b>{patientName(r.patient_id)}</b> · {r.service}{r.code ? ` (${r.code})` : ''} · {r.payer_name}
                <Badge variant={r.status === 'approved' ? 'default' : r.status === 'requested' ? 'secondary' : 'destructive'}>{PRIOR_AUTH_LABELS[r.status as PriorAuthStatus] ?? r.status}</Badge>
                {a && <span className="flex items-center gap-1 text-xs text-destructive"><AlertTriangle className="h-3 w-3" />{alertText(a)}</span>}</div>
              <div className="text-xs text-muted-foreground">Needed by {fmt(r.needed_by)}{r.auth_number ? ` · Auth # ${r.auth_number}` : ''}{r.valid_through ? ` · valid through ${fmt(r.valid_through)}` : ''}</div>
              {nextPriorAuthSteps(r.status).length > 0 && (openId === r.id ? (
                <div className="flex flex-wrap items-end gap-2">
                  {r.status === 'requested' && <><div className="space-y-1"><Label htmlFor={`pa-no-${r.id}`}>Authorization #</Label><Input id={`pa-no-${r.id}`} maxLength={60} value={authNo} onChange={(e) => setAuthNo(e.target.value)} /></div>
                    <div className="space-y-1"><Label htmlFor={`pa-th-${r.id}`}>Valid through</Label><Input id={`pa-th-${r.id}`} type="date" value={through} onChange={(e) => setThrough(e.target.value)} /></div></>}
                  {nextPriorAuthSteps(r.status).map((st) => <Button key={st} size="sm" variant={st === 'approved' ? 'default' : 'outline'} disabled={s.saving} onClick={() => move(r, st)}>Mark {PRIOR_AUTH_LABELS[st].toLowerCase()}</Button>)}
                  <Button size="sm" variant="ghost" onClick={() => setOpenId(null)}>Cancel</Button>
                </div>
              ) : <Button size="sm" variant="outline" onClick={() => { setOpenId(r.id); setAuthNo(''); setThrough(''); }}>Record answer</Button>)}
            </div>
          );
        })}
      </CardContent></Card>
  );
}

function CostEstimate({ patients, patientName }: Props) {
  const tp = testPatients(patients);
  const [pid, setPid] = useState(''); const [charges, setCharges] = useState(''); const [selfPay, setSelfPay] = useState(false);
  const [copay, setCopay] = useState(''); const [ded, setDed] = useState(''); const [pct, setPct] = useState('20');
  const c = dollarsToCents(charges);
  const est = c === null ? null : costEstimate({ chargesCents: c, selfPay, copayCents: optCents(copay) ?? 0, deductibleLeftCents: optCents(ded) ?? 0, coinsurancePct: Number(pct) || 0 });
  return (
    <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Calculator className="h-4 w-4" />Patient cost estimate</CardTitle>
      <p className="text-xs text-muted-foreground">{ESTIMATE_NOTICE} Nothing here is saved.</p></CardHeader>
      <CardContent className="space-y-3">
        <div className="grid items-end gap-2 sm:grid-cols-6">
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="ce-p">Test patient</Label><select id="ce-p" className={sel} value={pid} onChange={(e) => { setPid(e.target.value); setSelfPay(/^self[\s-]?pay$/i.test(patients.find((x) => x.id === e.target.value)?.insurance_company ?? '')); }}><option value="">Choose…</option>{tp.map((x) => <option key={x.id} value={x.id}>{patientName(x.id)}</option>)}</select></div>
          <div className="space-y-1"><Label htmlFor="ce-c">Expected charges ($)</Label><Input id="ce-c" inputMode="decimal" value={charges} onChange={(e) => setCharges(e.target.value)} placeholder="200.00" /></div>
          <div className="space-y-1"><Label htmlFor="ce-s">Coverage</Label><select id="ce-s" className={sel} value={selfPay ? 'self' : 'ins'} onChange={(e) => setSelfPay(e.target.value === 'self')}><option value="ins">Insured</option><option value="self">Self-pay</option></select></div>
          {!selfPay && <><div className="space-y-1"><Label htmlFor="ce-cp">Copay ($)</Label><Input id="ce-cp" inputMode="decimal" value={copay} onChange={(e) => setCopay(e.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor="ce-d">Deductible left ($)</Label><Input id="ce-d" inputMode="decimal" value={ded} onChange={(e) => setDed(e.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor="ce-pct">Coinsurance (%)</Label><Input id="ce-pct" type="number" min={0} max={100} value={pct} onChange={(e) => setPct(e.target.value)} /></div></>}
        </div>
        {est && <div className="rounded-md border border-mansagold/40 bg-mansagold/5 p-3 text-sm" aria-label="Estimate result">
          <div>{pid ? `${patientName(pid)} — ` : ''}estimated patient share: <b className="text-lg">{formatCents(est.patientCents)}</b></div>
          {!selfPay && <div className="text-xs text-muted-foreground">Expected from insurer: {formatCents(est.insurerCents)}</div>}
          <div className="text-xs text-muted-foreground">ESTIMATE — NOT A BILL · practice rehearsal</div></div>}
      </CardContent></Card>
  );
}
