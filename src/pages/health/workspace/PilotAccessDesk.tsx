import { useState } from 'react';
import { format } from 'date-fns';
import { CalendarPlus, ClipboardCheck, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { APPT_LENGTHS, combineLocal, VISIT_TYPE_LABELS, type VisitType } from '@/lib/clinical/scheduling';
import { changedDetails, patientDetails, SELF_BOOK_TYPES, validateSlot, VISIT_FOCUS } from '@/lib/clinical/pilot-flow';
import { usePilotPrivacy } from './PilotPrivacy';
import { usePilotAction, usePilotQuery } from './usePilotFlow';
import type { Row } from './hc';

type Props = { clinicId: string; patients: Row[]; providers: Row[]; onChanged: () => Promise<unknown> };
export default function PilotAccessDesk(props: Props) {
  return <section className="space-y-3 border-t pt-5" aria-label="Patient access desk"><h2 className="text-lg font-semibold">Patient access desk <Badge variant="outline">Fictional only</Badge></h2><Tabs defaultValue="slots"><TabsList className="h-auto flex-wrap"><TabsTrigger value="slots"><CalendarPlus className="mr-1 h-4 w-4" />Patient booking</TabsTrigger><TabsTrigger value="checkins"><ClipboardCheck className="mr-1 h-4 w-4" />Pre-visit check-in</TabsTrigger></TabsList><TabsContent value="slots"><SlotDesk {...props} /></TabsContent><TabsContent value="checkins"><CheckinDesk {...props} /></TabsContent></Tabs></section>;
}

function SlotDesk({ clinicId, patients, providers, onChanged }: Props) {
  const slots = usePilotQuery('hc_pilot_staff_slots', { _clinic: clinicId });
  const waiting = usePilotQuery('hc_pilot_waitlist', { clinic_id: clinicId }, 'table');
  const appts = usePilotQuery('hc_pilot_appointments', { clinic_id: clinicId }, 'table');
  const { name } = usePilotPrivacy();
  const [f, setF] = useState({ provider: '', date: format(new Date(), 'yyyy-MM-dd'), time: '09:00', duration: 20, type: 'follow_up' });
  const action = usePilotAction();
  const reload = async () => { await Promise.all([slots.reload(), waiting.reload(), appts.reload(), onChanged()]); };
  const providerName = (id: string) => providers.find((p) => p.user_id === id)?.display_name || 'Care team provider';
  const current = slots.rows.filter((s) => s.published && new Date(s.starts_at) > new Date()).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  return <div className="space-y-4">
    <form className="space-y-3 border-y py-4" onSubmit={(e) => { e.preventDefault(); const start = combineLocal(f.date, f.time); const problem = validateSlot(start, f.duration, f.type); if (problem || !start || !f.provider) { action.setError(problem ?? 'Choose a provider.'); return; } void action.run('hc_pilot_publish_slot', { _clinic: clinicId, _provider: f.provider, _start: start.toISOString(), _duration: f.duration, _type: f.type }, async () => { await reload(); toast.success('Booking slot published in My Chart'); }); }}>
      <h3 className="font-medium">Publish a bookable slot</h3><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Select value={f.provider} onValueChange={(v) => setF({ ...f, provider: v })}><SelectTrigger aria-label="Slot provider"><SelectValue placeholder="Provider" /></SelectTrigger><SelectContent>{providers.map((p) => <SelectItem key={p.user_id} value={p.user_id}>{providerName(p.user_id)}</SelectItem>)}</SelectContent></Select>
        <Input type="date" aria-label="Slot date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /><Input type="time" aria-label="Slot time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} />
        <Select value={String(f.duration)} onValueChange={(v) => setF({ ...f, duration: Number(v) })}><SelectTrigger aria-label="Slot length"><SelectValue /></SelectTrigger><SelectContent>{APPT_LENGTHS.map((n) => <SelectItem key={n} value={String(n)}>{n} minutes</SelectItem>)}</SelectContent></Select>
        <Select value={f.type} onValueChange={(v) => setF({ ...f, type: v })}><SelectTrigger aria-label="Slot visit type"><SelectValue /></SelectTrigger><SelectContent>{SELF_BOOK_TYPES.map((t) => <SelectItem key={t} value={t}>{VISIT_TYPE_LABELS[t]}</SelectItem>)}</SelectContent></Select>
      </div><Button type="submit" disabled={action.busy || !providers.length}>{action.busy ? 'Saving…' : 'Publish slot'}</Button>{!providers.length && <p className="text-sm text-muted-foreground">No clinic provider is available.</p>}
    </form>
    {action.error && <p role="alert" className="text-sm text-destructive">{action.error}</p>}
    <div className="flex items-center justify-between gap-3"><h3 className="font-medium">Published availability</h3><Button variant="outline" size="icon" aria-label="Refresh patient booking" onClick={() => void reload()}><RefreshCw className="h-4 w-4" /></Button></div>
    {[slots, waiting, appts].map((q, i) => q.error && <p key={i} role="alert" className="text-sm text-destructive">{q.error}</p>)}
    {slots.loading || appts.loading ? <p role="status" className="text-sm text-muted-foreground">Loading slots…</p> : !slots.error && !appts.error && current.length === 0 ? <p className="text-sm text-muted-foreground">No future slots published.</p> : !slots.error && !appts.error && <div className="divide-y border-y">{current.map((s) => {
      const booked = appts.rows.find((a) => a.provider_id === s.provider_id && ['scheduled', 'checked_in'].includes(a.status) && Date.parse(a.starts_at) < Date.parse(s.starts_at) + s.duration_min * 60000 && Date.parse(a.starts_at) + a.duration_min * 60000 > Date.parse(s.starts_at));
      return <article key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-medium">{format(new Date(s.starts_at), 'EEE, MMM d · h:mm a')}</p><p className="text-sm text-muted-foreground">{providerName(s.provider_id)} · {s.duration_min} min · {VISIT_TYPE_LABELS[s.visit_type as VisitType]}</p>{!booked && s.offer_patient_id && <p className="text-sm text-muted-foreground">First offer: {name(patients.find((p) => p.id === s.offer_patient_id))}</p>}</div><div className="flex items-center gap-2"><Badge variant="outline">{booked ? 'Booked' : s.offer_patient_id ? 'Offered in My Chart' : 'Available'}</Badge><Button size="sm" variant="ghost" disabled={action.busy} onClick={() => { if (window.confirm('Withdraw this slot from My Chart? Existing appointments will not be cancelled.')) void action.run('hc_pilot_withdraw_slot', { _slot: s.id }, async () => { await reload(); toast.success('Slot withdrawn; appointments unchanged'); }); }}>Withdraw</Button></div></article>;
    })}</div>}
    <h3 className="font-medium">Cancellation waitlist</h3>{waiting.loading ? <p role="status" className="text-sm text-muted-foreground">Loading waitlist…</p> : !waiting.error && <div className="divide-y">{waiting.rows.filter((w) => w.status === 'waiting' && new Date(w.latest_at) > new Date()).sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)).map((w, i) => <div key={w.id} className="py-3 text-sm"><span className="font-medium">{i + 1}. {name(patients.find((p) => p.id === w.patient_id))}</span><p className="text-muted-foreground">{providerName(w.provider_id)} · {VISIT_TYPE_LABELS[w.visit_type as VisitType]} · {w.duration_min} min · {format(new Date(w.earliest_at), 'MMM d')}–{format(new Date(w.latest_at), 'MMM d')} · joined {format(new Date(w.created_at), 'MMM d, h:mm a')}</p></div>)}{!waiting.rows.some((w) => w.status === 'waiting' && new Date(w.latest_at) > new Date()) && <p className="text-sm text-muted-foreground">No active waitlist entries.</p>}</div>}
  </div>;
}

function CheckinDesk({ clinicId, patients, onChanged }: Props) {
  const submissions = usePilotQuery('hc_pilot_checkins', { clinic_id: clinicId }, 'table');
  const appts = usePilotQuery('hc_pilot_appointments', { clinic_id: clinicId }, 'table');
  const { name } = usePilotPrivacy();
  const [filter, setFilter] = useState('pending');
  const reload = async () => { await submissions.reload(); await onChanged(); };
  return <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-medium">Pre-visit submissions</h3><Select value={filter} onValueChange={setFilter}><SelectTrigger className="w-52" aria-label="Submission status"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="pending">Awaiting staff review</SelectItem><SelectItem value="all">All submissions</SelectItem><SelectItem value="accepted">Accepted</SelectItem><SelectItem value="returned">Returned for correction</SelectItem></SelectContent></Select><Button size="icon" variant="outline" aria-label="Refresh check-ins" onClick={() => void reload()}><RefreshCw className="h-4 w-4" /></Button></div>
    {[submissions, appts].map((q, i) => q.error && <p key={i} role="alert" className="text-sm text-destructive">{q.error}</p>)}
    {submissions.loading || appts.loading ? <p role="status" className="text-sm text-muted-foreground">Loading submissions…</p> : !submissions.error && !appts.error && <div className="divide-y border-y">{submissions.rows.filter((c) => filter === 'all' || c.status === filter).map((c) => <CheckinReview key={`${c.id}:${c.updated_at}`} submission={c} patient={patients.find((p) => p.id === c.patient_id)} patientName={name(patients.find((p) => p.id === c.patient_id))} appointment={appts.rows.find((a) => a.id === c.appointment_id)} onSaved={reload} />)}{!submissions.rows.some((c) => filter === 'all' || c.status === filter) && <p className="py-5 text-sm text-muted-foreground">No submissions match this view.</p>}</div>}
  </div>;
}

function CheckinReview({ submission: c, patient, patientName, appointment, onSaved }: { submission: Row; patient?: Row; patientName: string; appointment?: Row; onSaved: () => Promise<void> }) {
  const [reason, setReason] = useState('');
  const action = usePilotAction();
  const changes = changedDetails(c.details, c.baseline);
  const acceptAllowed = appointment?.status === 'scheduled' && new Date(appointment.starts_at) > new Date();
  const review = (decision: string) => action.run('hc_pilot_review_checkin', { _submission: c.id, _decision: decision, _expected: c.updated_at, _reason: reason.trim() || null }, async () => { await onSaved(); toast.success(decision === 'accepted' ? 'Fictional details accepted; arrival unchanged' : 'Submission returned for correction'); });
  return <article className="space-y-3 py-4"><div className="flex flex-wrap items-center gap-2"><h4 className="font-medium">{patientName}</h4><Badge variant={c.status === 'pending' ? 'default' : 'outline'}>{c.status}</Badge></div><p className="text-sm text-muted-foreground">{appointment ? format(new Date(appointment.starts_at), 'EEE, MMM d · h:mm a') : 'Appointment unavailable'} · {VISIT_FOCUS[c.visit_focus as keyof typeof VISIT_FOCUS]} · submitted {format(new Date(c.created_at), 'MMM d, h:mm a')}</p>
    <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b text-muted-foreground"><th className="py-2 pr-3 font-medium">Proposed change</th><th className="py-2 pr-3 font-medium">At submission</th><th className="py-2 pr-3 font-medium">Current chart</th><th className="py-2 font-medium">Proposed</th></tr></thead><tbody>{changes.map(({ key, label }) => <tr key={key} className="border-b"><td className="py-2 pr-3">{label}</td><td className="py-2 pr-3">{c.baseline[key] || '—'}</td><td className="py-2 pr-3">{patientDetails(patient ?? {})[key] || '—'}</td><td className="py-2">{c.details[key] || '—'}</td></tr>)}</tbody></table></div>{changes.length === 0 && <p className="text-sm text-muted-foreground">No contact or insurance changes proposed.</p>}
    <p className="text-xs text-muted-foreground">Sample acknowledgment: {c.acknowledgment_version} · made-up-data attestation received · not medical consent.</p>
    {c.reviewed_at && <p className="text-sm text-muted-foreground">Reviewed {format(new Date(c.reviewed_at), 'MMM d, h:mm a')}{c.review_reason ? ` · ${c.review_reason}` : ''}</p>}
    {c.status === 'pending' && <div className="space-y-2"><div className="space-y-1"><Label htmlFor={`review-${c.id}`}>Correction reason (required to return)</Label><Input id={`review-${c.id}`} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} /></div><div className="flex flex-wrap gap-2"><Button size="sm" disabled={action.busy || !acceptAllowed || !patient} onClick={() => { if (window.confirm('Accept these fictional contact and insurance changes? Appointment arrival remains unchanged.')) void review('accepted'); }}>Accept fictional details</Button><Button size="sm" variant="outline" disabled={action.busy} onClick={() => void review('returned')}>Return for correction</Button></div>{!acceptAllowed && <p className="text-sm text-muted-foreground">This appointment is no longer available for acceptance.</p>}</div>}{action.error && <p role="alert" className="text-sm text-destructive">{action.error}</p>}
  </article>;
}