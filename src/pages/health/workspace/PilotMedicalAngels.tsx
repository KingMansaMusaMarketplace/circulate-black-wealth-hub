import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { Activity, AlertTriangle, BellRing, ClipboardList, HeartPulse, Timer, UserPlus } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { roleLabel } from '@/lib/clinical/pilot-roles';
import {
  ALERT_STATUS_LABELS, BILLING_TRACKER_NOTICE, MISSED_READING_DAYS, READING_DAYS_THRESHOLD, RPM_ACTIVITIES, RPM_DEVICES, RPM_DEVICE_UNITS,
  RPM_PROGRAMS, STAFF_MINUTES_THRESHOLD, STARTER_LIMITS, TIME_ATTESTATION, daysSince, formatReading, localDateIso, monitoringPermissions,
  monitoringReadiness, nextAlertSteps, readingFlags, trackerPeriods, validateAlertResponse, validateEnrollment, validateLimits, validateReading,
  validateTimeLog, type AlertStatus, type RpmActivity, type RpmDevice, type RpmLimits, type RpmProgram,
} from '@/lib/clinical/medical-angels';
import { db, Row, useRows } from './hc';
import DataLoadErrors from './DataLoadErrors';
import { usePilotPrivacy } from './PilotPrivacy';

type Props = { clinicId: string; patients: Row[]; role?: string | null; userId?: string | null };
type Tab = 'monitor' | 'alerts' | 'billing' | 'enroll';
const sel = 'h-10 w-full rounded-md border bg-background px-2 text-sm';
const LIMIT_FIELDS: { k: keyof RpmLimits; l: string }[] = [
  { k: 'sys_high', l: 'Top pressure above' }, { k: 'sys_low', l: 'Top pressure below' },
  { k: 'dia_high', l: 'Bottom pressure above' }, { k: 'dia_low', l: 'Bottom pressure below' },
  { k: 'pulse_high', l: 'Pulse above' }, { k: 'pulse_low', l: 'Pulse below' },
  { k: 'glucose_high', l: 'Blood sugar above' }, { k: 'glucose_low', l: 'Blood sugar below' },
  { k: 'spo2_low', l: 'Oxygen below (%)' }, { k: 'weight_gain_lb', l: 'Weight gain of (lb)' },
];
const limitsOf = (e: Row): RpmLimits => Object.fromEntries(LIMIT_FIELDS.map((f) => [f.k, Number(e[f.k])])) as RpmLimits;
const nowLocalInput = () => format(new Date(), "yyyy-MM-dd'T'HH:mm");
const when = (iso?: string | null) => (iso ? format(new Date(iso), 'MMM d, h:mm a') : '—');

function useSave() {
  const busy = useRef(false); const [saving, setSaving] = useState(false); const [error, setError] = useState('');
  const run = async (fn: () => PromiseLike<{ data: unknown; error: { message: string } | null }>, ok: string, after: () => unknown) => {
    if (busy.current) return; busy.current = true; setSaving(true); setError('');
    try {
      const { data, error: e } = await fn(); if (e) throw new Error(e.message);
      if (data === null || data === undefined || (Array.isArray(data) && !data.length)) throw new Error('The change could not be confirmed. Refresh and try again.');
      toast.success(ok); await after();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save.'); } finally { busy.current = false; setSaving(false); }
  };
  return { saving, error, setError, run };
}

const Notice = () => (
  <div role="note" className="flex gap-3 rounded-lg border border-mansagold/50 bg-mansagold/10 p-4 text-sm">
    <HeartPulse className="mt-0.5 h-5 w-5 shrink-0 text-mansagold" />
    <div><b className="text-foreground">MedicalAngels.ai · remote patient monitoring by 1325 Clinical · sample data only.</b>{' '}
      <span className="text-muted-foreground">Made-up test patients only. No home device is connected — staff type readings in for practice. The doctor sets every alert limit; the system flags and organizes, it never diagnoses. Nothing is sent to a patient or an insurer.</span></div>
  </div>
);

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const min = Math.min(...values); const max = Math.max(...values); const span = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 116 + 2},${30 - ((v - min) / span) * 26}`).join(' ');
  return <svg viewBox="0 0 120 32" className="h-8 w-28 text-mansagold" role="img" aria-label={`Trend of the last ${values.length} readings`}><polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" /></svg>;
}

function LimitsGrid({ limits, onChange, idPrefix }: { limits: RpmLimits; onChange: (l: RpmLimits) => void; idPrefix: string }) {
  return (
    <div className="grid gap-2 sm:grid-cols-5">
      {LIMIT_FIELDS.map((f) => (
        <div key={`${idPrefix}-${f.k}`} className="space-y-1"><Label htmlFor={`${idPrefix}-${f.k}`} className="text-xs">{f.l}</Label>
          <Input id={`${idPrefix}-${f.k}`} type="number" step={f.k === 'weight_gain_lb' ? '0.5' : '1'} value={String(limits[f.k])} onChange={(e) => onChange({ ...limits, [f.k]: Number(e.target.value) })} /></div>
      ))}
    </div>
  );
}

/** MedicalAngels.ai: home-monitoring dashboard, alerts and billing tracker for made-up test patients. */
export default function PilotMedicalAngels({ clinicId, patients, role = null, userId = null }: Props) {
  const perms = monitoringPermissions(role);
  const { name } = usePilotPrivacy();
  const clinical = perms.viewReadings ? clinicId : null;
  const enrollments = useRows('hc_pilot_rpm_enrollments', clinical, { order: 'created_at', asc: true });
  const readings = useRows('hc_pilot_rpm_readings', clinical, { order: 'taken_at', asc: false });
  const alerts = useRows('hc_pilot_rpm_alerts', clinical, { order: 'created_at', asc: false });
  const timeLogs = useRows('hc_pilot_rpm_time_logs', clinical, { order: 'performed_on', asc: false });
  const members = useRows('hc_members', clinical, { order: 'created_at', asc: true, select: 'user_id, role, display_name' });
  const [tab, setTab] = useState<Tab>(perms.viewReadings ? 'monitor' : 'billing');
  const [trackerRevision, setTrackerRevision] = useState(0);
  const patientById = useMemo(() => new Map(patients.map((p) => [p.id, p])), [patients]);
  const patientName = (id: string) => (patientById.get(id) ? name(patientById.get(id)!) : 'Test patient');
  const who = (uid?: string | null) => { if (!uid) return '—'; if (uid === userId) return 'you'; const m = members.rows.find((x) => x.user_id === uid); return m ? (m.display_name || roleLabel(m.role)) : 'a team member'; };

  const reloadAlerts = alerts.reload;
  useEffect(() => {
    if (!clinical) return;
    let live = true;
    void (async () => { const { data } = await db.rpc('hc_pilot_rpm_flag_missed', { _clinic: clinical }); if (live && data) void reloadAlerts(); })();
    return () => { live = false; };
  }, [clinical, reloadAlerts]);

  const refresh = async () => { if (clinical) await db.rpc('hc_pilot_rpm_flag_missed', { _clinic: clinical }); await Promise.all([enrollments.reload(), readings.reload(), alerts.reload(), timeLogs.reload()]); setTrackerRevision((r) => r + 1); };
  const openAlerts = alerts.rows.filter((a) => a.status !== 'resolved');

  if (!perms.viewTracker) return <Card><CardContent className="p-6 text-sm text-muted-foreground">MedicalAngels.ai monitoring is open to the clinic’s doctors, nurses and billing staff.</CardContent></Card>;

  const tabs: { k: Tab; l: string; i: typeof Activity; show: boolean }[] = [
    { k: 'monitor', l: 'Monitoring dashboard', i: Activity, show: perms.viewReadings },
    { k: 'alerts', l: `Alerts${openAlerts.length ? ` (${openAlerts.length})` : ''}`, i: BellRing, show: perms.viewReadings },
    { k: 'billing', l: 'Billing tracker', i: ClipboardList, show: perms.viewTracker },
    { k: 'enroll', l: 'Enroll a test patient', i: UserPlus, show: perms.enrollAndSetLimits },
  ];

  return (
    <div className="space-y-4">
      <Notice />
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="MedicalAngels.ai sections">
        {tabs.filter((t) => t.show).map((t) => (
          <Button key={`angels-tab-${t.k}`} role="tab" aria-selected={tab === t.k} size="sm" variant={tab === t.k ? 'default' : 'outline'} onClick={() => setTab(t.k)}><t.i className="mr-1 h-4 w-4" />{t.l}</Button>
        ))}
      </div>
      <DataLoadErrors sources={[enrollments, readings, alerts, timeLogs]} />
      {tab === 'monitor' && perms.viewReadings && (
        <Monitor clinicId={clinicId} enrollments={enrollments.rows} readings={readings.rows} alerts={alerts.rows} timeLogs={timeLogs.rows} loading={enrollments.loading}
          patientName={patientName} canSetLimits={perms.enrollAndSetLimits} onChanged={refresh} onEnroll={() => setTab('enroll')} onAlerts={() => setTab('alerts')} />
      )}
      {tab === 'alerts' && perms.viewReadings && <Alerts alerts={alerts.rows} loading={alerts.loading} patientName={patientName} who={who} onChanged={refresh} />}
      {tab === 'billing' && <Tracker key={`angels-tracker-${trackerRevision}`} clinicId={clinicId} patientName={patientName} />}
      {tab === 'enroll' && perms.enrollAndSetLimits && (
        <Enroll clinicId={clinicId} patients={patients} enrollments={enrollments.rows} loading={enrollments.loading} patientName={patientName}
          onChanged={async () => { await refresh(); setTab('monitor'); }} />
      )}
    </div>
  );
}

type MonitorProps = { clinicId: string; enrollments: Row[]; readings: Row[]; alerts: Row[]; timeLogs: Row[]; loading: boolean; patientName: (id: string) => string; canSetLimits: boolean; onChanged: () => Promise<unknown>; onEnroll: () => void; onAlerts: () => void };
function Monitor({ clinicId, enrollments, readings, alerts, timeLogs, loading, patientName, canSetLimits, onChanged, onEnroll, onAlerts }: MonitorProps) {
  const active = enrollments.filter((e) => e.status === 'active');
  const ended = enrollments.filter((e) => e.status === 'ended');
  const now = new Date();
  const open = alerts.filter((a) => a.status !== 'resolved').length;
  const quiet = active.filter((e) => { const last = readings.find((r) => r.enrollment_id === e.id)?.taken_at ?? e.created_at; return (daysSince(last, now) ?? 0) >= MISSED_READING_DAYS; }).length;
  if (!loading && enrollments.length === 0) {
    return <Card><CardContent className="space-y-3 p-6 text-sm"><p className="text-muted-foreground">No test patient is enrolled in home monitoring yet.</p>
      {canSetLimits ? <Button size="sm" onClick={onEnroll}><UserPlus className="mr-1 h-4 w-4" />Enroll a test patient or load samples</Button> : <p className="text-muted-foreground">The clinic owner or a doctor enrolls test patients and sets their alert limits.</p>}</CardContent></Card>;
  }
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Card><CardContent className="p-4"><div className="text-xs uppercase text-muted-foreground">Test patients monitored</div><div className="text-2xl font-semibold">{active.length}</div></CardContent></Card>
        <Card><CardContent className="p-4"><div className="text-xs uppercase text-muted-foreground">Alerts waiting</div><div className="flex items-center gap-2 text-2xl font-semibold">{open}{open > 0 && <Button size="sm" variant="outline" onClick={onAlerts}>Open alerts</Button>}</div></CardContent></Card>
        <Card><CardContent className="p-4"><div className="text-xs uppercase text-muted-foreground">No reading for {MISSED_READING_DAYS}+ days</div><div className="text-2xl font-semibold">{quiet}</div></CardContent></Card>
      </div>
      {active.map((e) => (
        <EnrollmentCard key={`angels-enr-${e.id}`} clinicId={clinicId} enrollment={e} readings={readings.filter((r) => r.enrollment_id === e.id)}
          openAlerts={alerts.filter((a) => a.enrollment_id === e.id && a.status !== 'resolved').length}
          minutes30={timeLogs.filter((t) => t.enrollment_id === e.id && (daysSince(`${t.performed_on}T12:00:00`, now) ?? 99) < 30).reduce((s, t) => s + Number(t.minutes), 0)}
          patientName={patientName(e.patient_id)} canSetLimits={canSetLimits} onChanged={onChanged} />
      ))}
      {ended.length > 0 && <Card><CardHeader className="pb-2"><CardTitle className="text-base">Monitoring ended</CardTitle></CardHeader><CardContent className="space-y-1 text-sm text-muted-foreground">
        {ended.map((e) => <div key={`angels-ended-${e.id}`}>{patientName(e.patient_id)} · {RPM_PROGRAMS[e.program as RpmProgram] ?? e.program} · ended {when(e.ended_at)} — {e.ended_reason}</div>)}</CardContent></Card>}
    </div>
  );
}

type CardProps = { clinicId: string; enrollment: Row; readings: Row[]; openAlerts: number; minutes30: number; patientName: string; canSetLimits: boolean; onChanged: () => Promise<unknown> };
function EnrollmentCard({ clinicId, enrollment: e, readings, openAlerts, minutes30, patientName, canSetLimits, onChanged }: CardProps) {
  const [panel, setPanel] = useState<'reading' | 'time' | 'limits' | 'end' | 'history' | null>(null);
  const limits = limitsOf(e); const devices = e.devices as RpmDevice[]; const now = new Date();
  const last = readings[0]?.taken_at ?? null; const quietDays = daysSince(last ?? e.created_at, now) ?? 0;
  const s = useSave();
  // Add reading
  const [kind, setKind] = useState<RpmDevice>(devices[0]); const [v1, setV1] = useState(''); const [v2, setV2] = useState(''); const [pulse, setPulse] = useState('');
  const [taken, setTaken] = useState(nowLocalInput); const [note, setNote] = useState('');
  const input = { kind, value: Number(v1), value2: kind === 'blood_pressure' && v2.trim() ? Number(v2) : null, pulse: pulse.trim() ? Number(pulse) : null, note: note.trim() || null };
  const prevWeight = readings.find((r) => r.kind === 'weight')?.value;
  const preview = v1.trim() && !validateReading(input, devices) ? readingFlags(input, limits, prevWeight == null ? null : Number(prevWeight)) : [];
  const saveReading = () => {
    if (!v1.trim()) { s.setError('Enter the reading.'); return; }
    const v = validateReading(input, devices); if (v) { s.setError(v); return; }
    const at = new Date(taken); if (Number.isNaN(at.getTime()) || at.getTime() > Date.now() + 300_000) { s.setError('The reading time cannot be in the future.'); return; }
    void s.run(async () => db.from('hc_pilot_rpm_readings').insert({ ...input, clinic_id: clinicId, enrollment_id: e.id, patient_id: e.patient_id, taken_at: at.toISOString(), created_by: (await db.auth.getUser()).data?.user?.id }).select('id'),
      'Reading saved', () => { setV1(''); setV2(''); setPulse(''); setNote(''); setTaken(nowLocalInput()); setPanel(null); return onChanged(); });
  };
  // Log time
  const [mins, setMins] = useState(''); const [activity, setActivity] = useState<RpmActivity>('data_review'); const [on, setOn] = useState(() => localDateIso(new Date())); const [attested, setAttested] = useState(false); const [tNote, setTNote] = useState('');
  const saveTime = () => {
    const t = { minutes: Number(mins), activity, performed_on: on, attested, note: tNote.trim() || null, today: localDateIso(new Date()) };
    const v = validateTimeLog(t); if (v) { s.setError(v); return; }
    void s.run(async () => db.from('hc_pilot_rpm_time_logs').insert({ clinic_id: clinicId, enrollment_id: e.id, patient_id: e.patient_id, minutes: t.minutes, activity, performed_on: on, attested: true, note: t.note, created_by: (await db.auth.getUser()).data?.user?.id }).select('id'),
      'Time recorded', () => { setMins(''); setTNote(''); setAttested(false); setPanel(null); return onChanged(); });
  };
  // Limits / end
  const [draft, setDraft] = useState<RpmLimits>(limits); const [confirmed, setConfirmed] = useState(false); const [reason, setReason] = useState('');
  const saveLimits = () => {
    const v = validateLimits(draft); if (v) { s.setError(v); return; }
    if (!confirmed) { s.setError('The doctor must confirm the alert limits for this patient.'); return; }
    void s.run(() => db.from('hc_pilot_rpm_enrollments').update(draft).eq('id', e.id).eq('status', 'active').select('id'), 'Alert limits updated', () => { setConfirmed(false); setPanel(null); return onChanged(); });
  };
  const endMonitoring = () => {
    if (reason.trim().length < 3) { s.setError('Give a short reason for ending monitoring.'); return; }
    void s.run(() => db.from('hc_pilot_rpm_enrollments').update({ status: 'ended', ended_reason: reason.trim() }).eq('id', e.id).eq('status', 'active').select('id'), 'Monitoring ended', () => { setPanel(null); return onChanged(); });
  };
  const toggle = (p: typeof panel) => { s.setError(''); setPanel(panel === p ? null : p); };
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <HeartPulse className="h-4 w-4 text-mansagold" />{patientName}
          <Badge variant="secondary">{RPM_PROGRAMS[e.program as RpmProgram] ?? e.program}</Badge>
          {e.is_sample && <Badge variant="outline">Sample history</Badge>}
          {openAlerts > 0 && <Badge variant="destructive">{openAlerts} alert{openAlerts === 1 ? '' : 's'} waiting</Badge>}
          {quietDays >= MISSED_READING_DAYS && <span className="flex items-center gap-1 text-xs font-normal text-destructive"><AlertTriangle className="h-3 w-3" />No reading for {quietDays} days</span>}
        </CardTitle>
        <p className="text-xs text-muted-foreground">Last reading {last ? when(last) : 'none yet'} · staff time in the last 30 days: {minutes30} min · practice consent {format(new Date(`${e.consent_on}T12:00:00`), 'MMM d, yyyy')}{e.education_on ? ` · device teaching ${format(new Date(`${e.education_on}T12:00:00`), 'MMM d, yyyy')}` : ' · device teaching not recorded'}</p>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {devices.map((d) => {
            const rows = readings.filter((r) => r.kind === d); const latest = rows[0];
            return (
              <div key={`angels-dev-${e.id}-${d}`} className="rounded-md border p-3">
                <div className="text-xs uppercase text-muted-foreground">{RPM_DEVICES[d]}</div>
                <div className="text-lg font-semibold">{latest ? formatReading(latest as never) : '—'}</div>
                <div className="flex items-end justify-between gap-2"><span className="text-xs text-muted-foreground">{latest ? when(latest.taken_at) : 'No readings yet'}{latest?.pulse ? ` · pulse ${latest.pulse}` : ''}</span>
                  <Sparkline values={rows.slice(0, 14).map((r) => Number(r.value)).reverse()} /></div>
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant={panel === 'reading' ? 'default' : 'outline'} onClick={() => toggle('reading')}><Activity className="mr-1 h-4 w-4" />Add a reading</Button>
          <Button size="sm" variant={panel === 'time' ? 'default' : 'outline'} onClick={() => toggle('time')}><Timer className="mr-1 h-4 w-4" />Log staff time</Button>
          <Button size="sm" variant={panel === 'history' ? 'default' : 'outline'} onClick={() => toggle('history')}>Recent readings</Button>
          {canSetLimits && <Button size="sm" variant={panel === 'limits' ? 'default' : 'outline'} onClick={() => { setDraft(limits); setConfirmed(false); toggle('limits'); }}>Alert limits</Button>}
          {canSetLimits && <Button size="sm" variant="ghost" onClick={() => toggle('end')}>End monitoring</Button>}
        </div>
        {panel === 'reading' && (
          <div className="space-y-2 rounded-md border p-3">
            <div className="grid items-end gap-2 sm:grid-cols-6">
              <div className="space-y-1"><Label htmlFor={`rd-k-${e.id}`}>Device</Label><select id={`rd-k-${e.id}`} className={sel} value={kind} onChange={(ev) => setKind(ev.target.value as RpmDevice)}>{devices.map((d) => <option key={d} value={d}>{RPM_DEVICES[d]}</option>)}</select></div>
              <div className="space-y-1"><Label htmlFor={`rd-v1-${e.id}`}>{kind === 'blood_pressure' ? 'Top number' : `Reading (${RPM_DEVICE_UNITS[kind]})`}</Label><Input id={`rd-v1-${e.id}`} inputMode="decimal" value={v1} onChange={(ev) => setV1(ev.target.value)} /></div>
              {kind === 'blood_pressure' && <div className="space-y-1"><Label htmlFor={`rd-v2-${e.id}`}>Bottom number</Label><Input id={`rd-v2-${e.id}`} inputMode="decimal" value={v2} onChange={(ev) => setV2(ev.target.value)} /></div>}
              <div className="space-y-1"><Label htmlFor={`rd-p-${e.id}`}>Pulse (optional)</Label><Input id={`rd-p-${e.id}`} inputMode="numeric" value={pulse} onChange={(ev) => setPulse(ev.target.value)} /></div>
              <div className="space-y-1 sm:col-span-2"><Label htmlFor={`rd-t-${e.id}`}>Taken at</Label><Input id={`rd-t-${e.id}`} type="datetime-local" value={taken} onChange={(ev) => setTaken(ev.target.value)} /></div>
              <div className="space-y-1 sm:col-span-4"><Label htmlFor={`rd-n-${e.id}`}>Note (optional)</Label><Input id={`rd-n-${e.id}`} maxLength={200} value={note} onChange={(ev) => setNote(ev.target.value)} placeholder="Typed in by staff for practice" /></div>
              <Button disabled={s.saving} onClick={saveReading}>{s.saving ? 'Saving…' : 'Save reading'}</Button>
            </div>
            {preview.length > 0 && <p className="flex items-start gap-1 text-xs text-destructive"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />Saving this will raise an alert: {preview.join('; ')}.</p>}
            <p className="text-xs text-muted-foreground">Readings cannot be edited or erased after saving.</p>
          </div>
        )}
        {panel === 'time' && (
          <div className="space-y-2 rounded-md border p-3">
            <div className="grid items-end gap-2 sm:grid-cols-5">
              <div className="space-y-1"><Label htmlFor={`tm-m-${e.id}`}>Minutes</Label><Input id={`tm-m-${e.id}`} inputMode="numeric" value={mins} onChange={(ev) => setMins(ev.target.value)} placeholder="10" /></div>
              <div className="space-y-1"><Label htmlFor={`tm-a-${e.id}`}>Spent on</Label><select id={`tm-a-${e.id}`} className={sel} value={activity} onChange={(ev) => setActivity(ev.target.value as RpmActivity)}>{Object.entries(RPM_ACTIVITIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
              <div className="space-y-1"><Label htmlFor={`tm-d-${e.id}`}>Date</Label><Input id={`tm-d-${e.id}`} type="date" max={localDateIso(new Date())} value={on} onChange={(ev) => setOn(ev.target.value)} /></div>
              <div className="space-y-1 sm:col-span-2"><Label htmlFor={`tm-n-${e.id}`}>Note (optional)</Label><Input id={`tm-n-${e.id}`} maxLength={200} value={tNote} onChange={(ev) => setTNote(ev.target.value)} /></div>
            </div>
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={attested} onChange={(ev) => setAttested(ev.target.checked)} /><span>{TIME_ATTESTATION}</span></label>
            <Button size="sm" disabled={s.saving} onClick={saveTime}>{s.saving ? 'Saving…' : 'Record time'}</Button>
          </div>
        )}
        {panel === 'history' && (
          <div className="space-y-1 rounded-md border p-3 text-sm">
            {readings.length === 0 && <p className="text-muted-foreground">No readings yet.</p>}
            {readings.slice(0, 20).map((r) => <div key={`angels-rd-${r.id}`} className="flex flex-wrap gap-2"><span className="w-36 text-muted-foreground">{when(r.taken_at)}</span><b>{formatReading(r as never)}</b><span className="text-muted-foreground">{RPM_DEVICES[r.kind as RpmDevice]}{r.pulse ? ` · pulse ${r.pulse}` : ''}{r.note ? ` · ${r.note}` : ''}{r.is_sample ? ' · sample' : ''}</span></div>)}
          </div>
        )}
        {panel === 'limits' && canSetLimits && (
          <div className="space-y-2 rounded-md border p-3">
            <p className="text-xs text-muted-foreground">An alert is written when a reading passes one of these limits. New limits apply to readings saved from now on.</p>
            <LimitsGrid limits={draft} onChange={setDraft} idPrefix={`lim-${e.id}`} />
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={confirmed} onChange={(ev) => setConfirmed(ev.target.checked)} /><span>As the doctor, I am setting these alert limits for this test patient.</span></label>
            <Button size="sm" disabled={s.saving} onClick={saveLimits}>Save limits</Button>
          </div>
        )}
        {panel === 'end' && canSetLimits && (
          <div className="flex flex-wrap items-end gap-2 rounded-md border p-3">
            <div className="min-w-64 flex-1 space-y-1"><Label htmlFor={`end-${e.id}`}>Reason for ending monitoring</Label><Input id={`end-${e.id}`} maxLength={200} value={reason} onChange={(ev) => setReason(ev.target.value)} placeholder="Practice run finished" /></div>
            <Button size="sm" variant="destructive" disabled={s.saving} onClick={endMonitoring}>End monitoring</Button>
          </div>
        )}
        {s.error && <p role="alert" className="text-sm text-destructive">{s.error}</p>}
      </CardContent>
    </Card>
  );
}

function Alerts({ alerts, loading, patientName, who, onChanged }: { alerts: Row[]; loading: boolean; patientName: (id: string) => string; who: (uid?: string | null) => string; onChanged: () => Promise<unknown> }) {
  const [openId, setOpenId] = useState<string | null>(null); const [note, setNote] = useState(''); const s = useSave();
  const sorted = [...alerts].sort((a, b) => Number(a.status === 'resolved') - Number(b.status === 'resolved'));
  const move = (a: Row, status: AlertStatus) => {
    const patch: Row = { status };
    if (status === 'resolved') { const v = validateAlertResponse(note); if (v) { s.setError(v); return; } patch.response_note = note.trim(); }
    void s.run(() => db.from('hc_pilot_rpm_alerts').update(patch).eq('id', a.id).eq('status', a.status).select('id'), status === 'resolved' ? 'Alert resolved' : 'Alert marked as seen', () => { setOpenId(null); setNote(''); return onChanged(); });
  };
  return (
    <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><BellRing className="h-4 w-4" />Alerts</CardTitle>
      <p className="text-xs text-muted-foreground">The system writes an alert when a reading passes the doctor’s limit or readings stop for {MISSED_READING_DAYS}+ days. Staff decide what to do; an alert is not a diagnosis and this screen does not contact the patient or emergency services.</p></CardHeader>
      <CardContent className="space-y-3">
        {!loading && alerts.length === 0 && <p className="text-sm text-muted-foreground">No alerts yet.</p>}
        {s.error && <p role="alert" className="text-sm text-destructive">{s.error}</p>}
        {sorted.map((a) => (
          <div key={`angels-alert-${a.id}`} className="space-y-2 rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2"><b>{patientName(a.patient_id)}</b>
              <Badge variant={a.status === 'open' ? 'destructive' : a.status === 'acknowledged' ? 'secondary' : 'outline'}>{ALERT_STATUS_LABELS[a.status as AlertStatus] ?? a.status}</Badge>
              <Badge variant="outline">{a.kind === 'missed_readings' ? 'Missed readings' : 'Out of range'}</Badge>
              <span className="text-xs text-muted-foreground">raised {when(a.created_at)}</span></div>
            <div>{a.detail}</div>
            {(a.acknowledged_at || a.resolved_at) && <div className="text-xs text-muted-foreground">
              {a.acknowledged_at && <>Seen by {who(a.acknowledged_by)} · {when(a.acknowledged_at)}</>}{a.resolved_at && <> · Resolved by {who(a.resolved_by)} · {when(a.resolved_at)} — “{a.response_note}”</>}</div>}
            {nextAlertSteps(a.status).length > 0 && (openId === a.id ? (
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-64 flex-1 space-y-1"><Label htmlFor={`al-n-${a.id}`}>What was done</Label><Input id={`al-n-${a.id}`} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Called the patient; repeat reading tomorrow morning" /></div>
                <Button size="sm" disabled={s.saving} onClick={() => move(a, 'resolved')}>Resolve</Button>
                <Button size="sm" variant="ghost" onClick={() => setOpenId(null)}>Cancel</Button>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {a.status === 'open' && <Button size="sm" variant="outline" disabled={s.saving} onClick={() => move(a, 'acknowledged')}>Mark as seen</Button>}
                <Button size="sm" onClick={() => { s.setError(''); setNote(''); setOpenId(a.id); }}>Write response and resolve</Button>
              </div>
            ))}
          </div>
        ))}
      </CardContent></Card>
  );
}

function Tracker({ clinicId, patientName }: { clinicId: string; patientName: (id: string) => string }) {
  const periods = useMemo(() => trackerPeriods(new Date()), []);
  const [key, setKey] = useState(periods[0].key); const period = periods.find((p) => p.key === key) ?? periods[0];
  const [rows, setRows] = useState<Row[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    const { data, error: e } = await db.rpc('hc_pilot_rpm_summary', { _clinic: clinicId, _from: period.from, _to: period.to, _tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' });
    if (e) { setRows([]); setError('The tracker could not be loaded. Check your approved viewing and try again.'); } else setRows(data ?? []);
    setLoading(false);
  }, [clinicId, period.from, period.to]);
  useEffect(() => { void load(); }, [load]);
  const active = rows.filter((r) => r.status === 'active' || r.reading_days > 0 || r.staff_minutes > 0);
  const both = active.filter((r) => { const m = monitoringReadiness(r.reading_days, r.staff_minutes); return m.daysMet && m.firstMinutesMet; }).length;
  const Bar = ({ value, goal }: { value: number; goal: number }) => <div className="h-1.5 w-full rounded bg-muted" aria-hidden="true"><div className="h-1.5 rounded bg-mansagold" style={{ width: `${Math.min(100, (value / goal) * 100)}%` }} /></div>;
  return (
    <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><ClipboardList className="h-4 w-4" />Billing tracker</CardTitle>
      <p className="text-xs text-muted-foreground">{BILLING_TRACKER_NOTICE}</p></CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1"><Label htmlFor="angels-period">Period</Label><select id="angels-period" className={sel} value={key} onChange={(e) => setKey(e.target.value)}>{periods.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}</select></div>
          <div className="text-sm text-muted-foreground">{format(new Date(`${period.from}T12:00:00`), 'MMM d')} – {format(new Date(`${period.to}T12:00:00`), 'MMM d, yyyy')} · <b className="text-foreground">{both} of {active.length}</b> test patients meet both thresholds</div>
        </div>
        {error && <div role="alert" className="flex items-center gap-2 text-sm text-destructive">{error}<Button size="sm" variant="outline" onClick={() => void load()}>Try again</Button></div>}
        {loading && <p role="status" className="text-sm text-muted-foreground">Loading…</p>}
        {!loading && !error && active.length === 0 && <p className="text-sm text-muted-foreground">No monitoring activity in this period.</p>}
        {active.map((r) => {
          const m = monitoringReadiness(r.reading_days, r.staff_minutes);
          return (
            <div key={`angels-trk-${r.enrollment_id}`} className="grid gap-3 rounded-md border p-3 text-sm sm:grid-cols-[1.2fr_1fr_1fr_1fr]">
              <div><b>{patientName(r.patient_id)}</b><div className="text-xs text-muted-foreground">{RPM_PROGRAMS[r.program as RpmProgram] ?? r.program}{r.status === 'ended' ? ' · ended' : ''}</div>
                <div className="text-xs text-muted-foreground">Device teaching: {r.education_on ? format(new Date(`${r.education_on}T12:00:00`), 'MMM d, yyyy') : 'not recorded'}</div></div>
              <div className="space-y-1"><div>Days with readings: <b>{m.readingDays}</b> of {READING_DAYS_THRESHOLD}</div><Bar value={m.readingDays} goal={READING_DAYS_THRESHOLD} />
                <div className="text-xs text-muted-foreground">{m.daysMet ? 'Threshold met' : `${m.daysToGo} more day${m.daysToGo === 1 ? '' : 's'} needed`}</div></div>
              <div className="space-y-1"><div>Staff minutes: <b>{m.staffMinutes}</b> of {STAFF_MINUTES_THRESHOLD}</div><Bar value={m.staffMinutes} goal={STAFF_MINUTES_THRESHOLD} />
                <div className="text-xs text-muted-foreground">{m.firstMinutesMet ? `First ${STAFF_MINUTES_THRESHOLD} minutes met${m.extraBlocks ? ` · ${m.extraBlocks} further ${STAFF_MINUTES_THRESHOLD}-minute block${m.extraBlocks === 1 ? '' : 's'}` : ''}` : `${m.minutesToNext} more minute${m.minutesToNext === 1 ? '' : 's'} needed`}</div></div>
              <div className="space-y-1"><Badge variant={m.daysMet && m.firstMinutesMet ? 'default' : 'secondary'}>{m.daysMet && m.firstMinutesMet ? 'Both thresholds met' : 'Not yet met'}</Badge>
                <div className="text-xs text-muted-foreground">{r.open_alerts ? `${r.open_alerts} alert${r.open_alerts === 1 ? '' : 's'} still waiting` : 'No alerts waiting'}</div></div>
            </div>
          );
        })}
      </CardContent></Card>
  );
}

function Enroll({ clinicId, patients, enrollments, loading, patientName, onChanged }: { clinicId: string; patients: Row[]; enrollments: Row[]; loading: boolean; patientName: (id: string) => string; onChanged: () => Promise<unknown> }) {
  const activeIds = new Set(enrollments.filter((e) => e.status === 'active').map((e) => e.patient_id));
  const eligible = patients.filter((p) => !p.is_real && !p.archived_at && !activeIds.has(p.id));
  const today = localDateIso(new Date());
  const [pid, setPid] = useState(''); const [program, setProgram] = useState<RpmProgram>('hypertension'); const [devices, setDevices] = useState<RpmDevice[]>(['blood_pressure']);
  const [consent, setConsent] = useState(today); const [education, setEducation] = useState(''); const [limits, setLimits] = useState<RpmLimits>(STARTER_LIMITS); const [confirmed, setConfirmed] = useState(false);
  const s = useSave(); const [loadingSamples, setLoadingSamples] = useState(false);
  const flip = (d: RpmDevice) => setDevices((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]));
  const save = () => {
    const v = validateEnrollment({ patient_id: pid, program, devices, consent_on: consent, limits, limitsConfirmed: confirmed, today }); if (v) { s.setError(v); return; }
    if (education && education > today) { s.setError('The teaching date cannot be in the future.'); return; }
    void s.run(async () => db.from('hc_pilot_rpm_enrollments').insert({ clinic_id: clinicId, patient_id: pid, program, devices, consent_on: consent, education_on: education || null, ...limits, created_by: (await db.auth.getUser()).data?.user?.id }).select('id'),
      'Test patient enrolled', onChanged);
  };
  const loadSamples = async () => {
    if (loadingSamples) return; setLoadingSamples(true); s.setError('');
    const { data, error } = await db.rpc('hc_pilot_rpm_load_samples', { _clinic: clinicId });
    setLoadingSamples(false);
    if (error) { s.setError(error.message); return; }
    if (!data) { s.setError('This clinic has no sample patients to use. Enroll one of your own test patients instead.'); return; }
    toast.success(`Sample monitoring history loaded for ${data} sample patient${data === 1 ? '' : 's'}.`);
    await onChanged();
  };
  return (
    <div className="space-y-4">
      {!loading && enrollments.length === 0 && (
        <Card><CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
          <span className="text-muted-foreground">Want something to look at first? Load about three weeks of made-up readings, alerts and staff time for up to three of this clinic’s sample patients.</span>
          <Button size="sm" variant="outline" disabled={loadingSamples} onClick={() => void loadSamples()}>{loadingSamples ? 'Loading…' : 'Load sample monitoring data'}</Button></CardContent></Card>
      )}
      <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><UserPlus className="h-4 w-4" />Enroll a test patient</CardTitle>
        <p className="text-xs text-muted-foreground">Only the clinic owner or a doctor enrolls a patient and sets the alert limits. Made-up test patients only.</p></CardHeader>
        <CardContent className="space-y-3">
          <div className="grid items-end gap-2 sm:grid-cols-4">
            <div className="space-y-1"><Label htmlFor="en-p">Test patient</Label><select id="en-p" className={sel} value={pid} onChange={(e) => setPid(e.target.value)}><option value="">Choose…</option>{eligible.map((p) => <option key={p.id} value={p.id}>{patientName(p.id)}</option>)}</select></div>
            <div className="space-y-1"><Label htmlFor="en-pr">Program</Label><select id="en-pr" className={sel} value={program} onChange={(e) => setProgram(e.target.value as RpmProgram)}>{Object.entries(RPM_PROGRAMS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
            <div className="space-y-1"><Label htmlFor="en-c">Practice consent recorded on</Label><Input id="en-c" type="date" max={today} value={consent} onChange={(e) => setConsent(e.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor="en-e">Device teaching done on (optional)</Label><Input id="en-e" type="date" max={today} value={education} onChange={(e) => setEducation(e.target.value)} /></div>
          </div>
          <fieldset className="space-y-1"><legend className="text-sm font-medium">Home devices</legend>
            <div className="flex flex-wrap gap-4">{(Object.keys(RPM_DEVICES) as RpmDevice[]).map((d) => <label key={`en-dev-${d}`} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={devices.includes(d)} onChange={() => flip(d)} />{RPM_DEVICES[d]}</label>)}</div></fieldset>
          <div className="space-y-1"><div className="text-sm font-medium">Alert limits — raise an alert when…</div>
            <p className="text-xs text-muted-foreground">These are starting values only, not medical advice. The doctor reviews and sets the limits for each patient.</p>
            <LimitsGrid limits={limits} onChange={setLimits} idPrefix="en-lim" /></div>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /><span>As the doctor, I am setting these alert limits for this test patient.</span></label>
          {s.error && <p role="alert" className="text-sm text-destructive">{s.error}</p>}
          <Button disabled={s.saving} onClick={save}>{s.saving ? 'Saving…' : 'Enroll in monitoring'}</Button>
        </CardContent></Card>
    </div>
  );
}
