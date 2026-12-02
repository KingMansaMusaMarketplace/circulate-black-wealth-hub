import { useState } from 'react';
import { addDays, format } from 'date-fns';
import { CalendarPlus, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CHECKIN_ACK, DETAIL_FIELDS, isFictionalPatient, matchesMove, patientDetails, SELF_BOOK_TYPES, validateCheckin, VISIT_FOCUS, type BookableSlot } from '@/lib/clinical/pilot-flow';
import { APPT_LENGTHS, combineLocal, VISIT_TYPE_LABELS, type VisitType } from '@/lib/clinical/scheduling';
import { usePilotAction, usePilotQuery } from './usePilotFlow';
import type { Row } from './hc';

type Props = { patientId: string; clinicId: string; patient: Row | null; appointments: Row[]; onChanged: () => Promise<void> };
const slotLabel = (s: Row) => `${format(new Date(s.starts_at), 'EEE, MMM d · h:mm a')} · ${s.duration_min} min · ${s.provider_name}`;

export function PortalBooking({ patientId, clinicId, patient, appointments, onChanged }: Props) {
  const safe = !!patient && isFictionalPatient(patient);
  const slots = usePilotQuery('hc_pilot_portal_slots', { _patient: patientId }, 'rpc', safe);
  const providers = usePilotQuery('hc_pilot_portal_providers', { _patient: patientId }, 'rpc', safe);
  const waiting = usePilotQuery('hc_pilot_waitlist', { clinic_id: clinicId, patient_id: patientId }, 'table', safe);
  const action = usePilotAction();
  const [move, setMove] = useState<Row | null>(null);
  const [selected, setSelected] = useState('');
  const [provider, setProvider] = useState('all');
  const [visitType, setVisitType] = useState('all');
  const [showWaitlist, setShowWaitlist] = useState(false);
  const reload = async () => { await Promise.all([slots.reload(), providers.reload(), waiting.reload(), onChanged()]); };
  if (!safe) return <p role="alert" className="text-sm text-destructive">Booking is available only for your active made-up test patient.</p>;
  const upcoming = appointments.filter((a) => a.status === 'scheduled' && new Date(a.starts_at) > new Date());
  const available = slots.rows.filter((s) => (provider === 'all' || s.provider_id === provider) && (visitType === 'all' || s.visit_type === visitType) && (!move || matchesMove(s as BookableSlot, move as BookableSlot)));
  const book = () => {
    const slot = available.find((s) => s.id === selected);
    if (!slot) { action.setError('Choose an available slot.'); return; }
    if (!window.confirm(`${move ? 'Move your appointment to' : 'Book'} ${slotLabel(slot)}? Fictional patient only.`)) return;
    void action.run(move ? 'hc_pilot_move_slot' : 'hc_pilot_book_slot', move ? { _patient: patientId, _slot: selected, _move: move.id, _expected: move.updated_at } : { _patient: patientId, _slot: selected }, async () => { await reload(); setSelected(''); setMove(null); toast.success(move ? 'Appointment moved' : 'Test appointment booked'); });
  };
  return <section className="space-y-4" aria-label="Patient appointment booking">
    <header className="flex flex-wrap items-center justify-between gap-2"><h3 className="flex items-center gap-2 font-medium"><CalendarPlus className="h-4 w-4 text-mansagold" />{move ? 'Move appointment' : 'Book an appointment'}</h3><Button size="icon" variant="outline" aria-label="Refresh available appointments" disabled={action.busy} onClick={() => void reload()}><RefreshCw className="h-4 w-4" /></Button></header>
    {[slots, providers, waiting].map((q, i) => q.error && <p key={i} role="alert" className="text-sm text-destructive">{q.error}</p>)}
    <div className="grid gap-2 sm:grid-cols-2"><Select value={provider} onValueChange={(v) => { setProvider(v); setSelected(''); }}><SelectTrigger aria-label="Booking provider filter"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All providers</SelectItem>{providers.rows.map((p) => <SelectItem key={p.user_id} value={p.user_id}>{p.display_name}</SelectItem>)}</SelectContent></Select><Select value={visitType} onValueChange={(v) => { setVisitType(v); setSelected(''); }}><SelectTrigger aria-label="Booking visit type filter"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All visit types</SelectItem>{SELF_BOOK_TYPES.map((t) => <SelectItem key={t} value={t}>{VISIT_TYPE_LABELS[t]}</SelectItem>)}</SelectContent></Select></div>
    {slots.loading ? <p role="status" className="text-sm text-muted-foreground">Checking availability…</p> : !slots.error && <>
      {available.length ? <div className="space-y-3"><Select value={selected} onValueChange={setSelected}><SelectTrigger aria-label="Available appointment slot"><SelectValue placeholder="Choose a published time" /></SelectTrigger><SelectContent>{available.map((s) => <SelectItem key={s.id} value={s.id}>{s.is_offer ? 'Your waitlist offer · ' : ''}{slotLabel(s)} · {VISIT_TYPE_LABELS[s.visit_type as VisitType]}</SelectItem>)}</SelectContent></Select><div className="flex flex-wrap gap-2"><Button disabled={action.busy || !selected} onClick={book}>{action.busy ? 'Saving…' : move ? 'Confirm move' : 'Confirm booking'}</Button>{move && <Button variant="ghost" onClick={() => { setMove(null); setSelected(''); }}>Keep current appointment</Button>}</div></div> : <p className="text-sm text-muted-foreground">No matching times are currently available.{move ? ' Your original appointment is unchanged.' : ''}</p>}
      {available.filter((s) => s.is_offer).map((s) => {
        const entry = waiting.rows.find((w) => w.status === 'waiting' && w.provider_id === s.provider_id && w.visit_type === s.visit_type && Number(w.duration_min) === Number(s.duration_min) && new Date(s.starts_at) >= new Date(w.earliest_at) && new Date(s.starts_at) <= new Date(w.latest_at));
        return <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 border-y py-3 text-sm"><span><Badge variant="outline">Your waitlist offer</Badge><span className="mt-1 block">{slotLabel(s)}</span></span>{entry && <Button size="sm" variant="ghost" disabled={action.busy} onClick={() => void action.run('hc_pilot_waitlist_action', { _patient: patientId, _action: 'decline', _entry: entry.id, _slot: s.id }, async () => { await reload(); toast.success('Offer declined; you remain on the waitlist'); })}>Decline this offer</Button>}</div>;
      })}
    </>}
    {action.error && <p role="alert" className="text-sm text-destructive">{action.error}</p>}
    <h3 className="border-t pt-4 font-medium">Your upcoming bookings</h3>
    {upcoming.length === 0 && <p className="text-sm text-muted-foreground">No future booked appointments.</p>}
    {upcoming.map((a) => <article key={a.id} className="flex flex-wrap items-center justify-between gap-2 border-b py-3"><div><p className="font-medium">{format(new Date(a.starts_at), 'EEE, MMM d · h:mm a')}</p><p className="text-sm text-muted-foreground">{VISIT_TYPE_LABELS[a.visit_type as VisitType]} · {a.duration_min} min · {providers.rows.find((p) => p.user_id === a.provider_id)?.display_name || 'Care team provider'}</p></div><div className="flex gap-2"><Button size="sm" variant="outline" disabled={action.busy} onClick={() => { setMove(a); setSelected(''); setProvider('all'); setVisitType('all'); }}>Move</Button><Button size="sm" variant="ghost" disabled={action.busy} onClick={() => { if (window.confirm('Cancel this fictional appointment? This cannot be undone.')) void action.run('hc_pilot_portal_cancel', { _appointment: a.id, _expected: a.updated_at, _reason: 'Tester requested cancellation' }, async () => { await reload(); if (move?.id === a.id) setMove(null); toast.success('Appointment cancelled'); }); }}>Cancel appointment</Button></div></article>)}
    <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4"><h3 className="font-medium">Cancellation waitlist</h3><Button size="sm" variant="outline" onClick={() => setShowWaitlist(!showWaitlist)}>{showWaitlist ? 'Close waitlist form' : 'Join waitlist'}</Button></div>
    {showWaitlist && <WaitlistForm patientId={patientId} providers={providers.rows} onSaved={async () => { await reload(); setShowWaitlist(false); }} />}
    {waiting.rows.filter((w) => w.status === 'waiting').map((w) => <article key={w.id} className="flex flex-wrap items-center justify-between gap-2 border-b py-3 text-sm"><div>{providers.rows.find((p) => p.user_id === w.provider_id)?.display_name || 'Care team provider'} · {VISIT_TYPE_LABELS[w.visit_type as VisitType]} · {w.duration_min} min<p className="text-muted-foreground">{format(new Date(w.earliest_at), 'MMM d')}–{format(new Date(w.latest_at), 'MMM d')} · {new Date(w.latest_at) <= new Date() ? 'Date range ended' : 'Waiting'}</p></div><Button size="sm" variant="ghost" disabled={action.busy} onClick={() => void action.run('hc_pilot_waitlist_action', { _patient: patientId, _action: 'leave', _entry: w.id }, async () => { await reload(); toast.success('Left waitlist'); })}>Leave waitlist</Button></article>)}
    {!waiting.loading && !waiting.error && !waiting.rows.some((w) => w.status === 'waiting') && <p className="text-sm text-muted-foreground">You have no active waitlist entries.</p>}
  </section>;
}

function WaitlistForm({ patientId, providers, onSaved }: { patientId: string; providers: Row[]; onSaved: () => Promise<void> }) {
  const [f, setF] = useState({ provider: '', type: 'follow_up', duration: 20, first: format(new Date(), 'yyyy-MM-dd'), last: format(addDays(new Date(), 30), 'yyyy-MM-dd') });
  const action = usePilotAction();
  return <form className="space-y-3 py-3" onSubmit={(e) => { e.preventDefault(); const first = combineLocal(f.first, '00:00'); const last = combineLocal(f.last, '23:59'); if (!f.provider || !first || !last || last < first) { action.setError('Choose a provider and valid date range.'); return; } void action.run('hc_pilot_waitlist_action', { _patient: patientId, _action: 'join', _provider: f.provider, _type: f.type, _duration: f.duration, _earliest: first.toISOString(), _latest: last.toISOString() }, async () => { await onSaved(); toast.success('Joined the fictional-patient waitlist'); }); }}>
    <div className="grid gap-3 sm:grid-cols-2"><Select value={f.provider} onValueChange={(v) => setF({ ...f, provider: v })}><SelectTrigger aria-label="Waitlist provider"><SelectValue placeholder="Choose provider" /></SelectTrigger><SelectContent>{providers.map((p) => <SelectItem key={p.user_id} value={p.user_id}>{p.display_name}</SelectItem>)}</SelectContent></Select><Select value={f.type} onValueChange={(v) => setF({ ...f, type: v })}><SelectTrigger aria-label="Waitlist visit type"><SelectValue /></SelectTrigger><SelectContent>{SELF_BOOK_TYPES.map((t) => <SelectItem key={t} value={t}>{VISIT_TYPE_LABELS[t]}</SelectItem>)}</SelectContent></Select><Select value={String(f.duration)} onValueChange={(v) => setF({ ...f, duration: Number(v) })}><SelectTrigger aria-label="Waitlist length"><SelectValue /></SelectTrigger><SelectContent>{APPT_LENGTHS.map((n) => <SelectItem key={n} value={String(n)}>{n} minutes</SelectItem>)}</SelectContent></Select><div className="grid grid-cols-2 gap-2"><div className="space-y-1"><Label htmlFor="wait-first">Earliest date</Label><Input id="wait-first" type="date" value={f.first} onChange={(e) => setF({ ...f, first: e.target.value })} /></div><div className="space-y-1"><Label htmlFor="wait-last">Latest date</Label><Input id="wait-last" type="date" value={f.last} onChange={(e) => setF({ ...f, last: e.target.value })} /></div></div></div>{action.error && <p role="alert" className="text-sm text-destructive">{action.error}</p>}<Button type="submit" disabled={action.busy}>{action.busy ? 'Joining…' : 'Join cancellation waitlist'}</Button>
  </form>;
}

export function PortalCheckins({ patientId, clinicId, patient, appointments, onChanged }: Props) {
  const safe = !!patient && isFictionalPatient(patient);
  const submissions = usePilotQuery('hc_pilot_checkins', { clinic_id: clinicId, patient_id: patientId }, 'table', safe);
  const [appointmentId, setAppointmentId] = useState('');
  const future = appointments.filter((a) => a.status === 'scheduled' && new Date(a.starts_at) > new Date());
  const selected = future.find((a) => a.id === appointmentId);
  const pending = submissions.rows.some((c) => c.appointment_id === appointmentId && c.status === 'pending');
  if (!safe || !patient) return <p role="alert" className="text-sm text-destructive">Check-in is available only for your active made-up test patient.</p>;
  return <section className="space-y-4" aria-label="Patient pre-visit check-in"><div className="flex items-center justify-between gap-2"><h3 className="font-medium">Pre-visit check-in</h3><Button variant="outline" size="icon" aria-label="Refresh my check-in forms" onClick={() => void submissions.reload()}><RefreshCw className="h-4 w-4" /></Button></div>{submissions.error && <p role="alert" className="text-sm text-destructive">{submissions.error}</p>}
    {future.length ? <Select value={appointmentId} onValueChange={setAppointmentId}><SelectTrigger aria-label="Check-in appointment"><SelectValue placeholder="Choose your upcoming appointment" /></SelectTrigger><SelectContent>{future.map((a) => <SelectItem key={a.id} value={a.id}>{format(new Date(a.starts_at), 'EEE, MMM d · h:mm a')} · {VISIT_TYPE_LABELS[a.visit_type as VisitType]}</SelectItem>)}</SelectContent></Select> : <p className="text-sm text-muted-foreground">No future appointment is booked.</p>}
    {submissions.loading ? <p role="status" className="text-sm text-muted-foreground">Loading submitted forms…</p> : !submissions.error && selected && (pending ? <p className="text-sm text-muted-foreground">Your form is awaiting staff review. Appointment arrival has not been marked.</p> : <CheckinForm key={`${selected.id}:${submissions.rows.length}`} appointment={selected} patient={patient} onSaved={async () => { await submissions.reload(); await onChanged(); }} />)}
    <h3 className="border-t pt-4 font-medium">Submission history</h3>{!submissions.loading && !submissions.error && submissions.rows.map((c) => <article key={c.id} className="space-y-1 border-b py-3 text-sm"><div className="flex flex-wrap items-center gap-2"><Badge variant={c.status === 'pending' ? 'default' : 'outline'}>{c.status === 'pending' ? 'Awaiting review' : c.status === 'accepted' ? 'Accepted by staff' : 'Returned for correction'}</Badge><span>{format(new Date(c.created_at), 'MMM d, h:mm a')}</span></div><p className="text-muted-foreground">{VISIT_FOCUS[c.visit_focus as keyof typeof VISIT_FOCUS]} · {appointments.find((a) => a.id === c.appointment_id) ? format(new Date(appointments.find((a) => a.id === c.appointment_id)?.starts_at), 'MMM d, h:mm a') : 'Appointment unavailable'}</p>{c.review_reason && <p>{c.review_reason}</p>}{c.status === 'accepted' && <p className="text-muted-foreground">Fictional details reviewed. This does not confirm arrival.</p>}</article>)}{!submissions.loading && !submissions.error && !submissions.rows.length && <p className="text-sm text-muted-foreground">No forms submitted yet.</p>}
  </section>;
}

function CheckinForm({ appointment, patient, onSaved }: { appointment: Row; patient: Row; onSaved: () => Promise<void> }) {
  const [details, setDetails] = useState(() => patientDetails(patient));
  const [focus, setFocus] = useState('routine');
  const [ack, setAck] = useState(false);
  const [fictional, setFictional] = useState(false);
  const action = usePilotAction();
  return <form className="space-y-4 border-y py-4" onSubmit={(e) => { e.preventDefault(); const problem = validateCheckin(details, focus, ack, fictional); if (problem) { action.setError(problem); return; } void action.run('hc_pilot_submit_checkin', { _appointment: appointment.id, _details: details, _focus: focus, _ack: CHECKIN_ACK, _fictional: fictional }, async () => { await onSaved(); toast.success('Sample form submitted for staff review'); }); }}>
    <h4 className="font-medium">Fictional contact and insurance information</h4><div className="grid gap-3 sm:grid-cols-2">{DETAIL_FIELDS.map(({ key, label, max }) => <div key={key} className="space-y-1"><Label htmlFor={`checkin-${key}`}>{label}</Label><Input id={`checkin-${key}`} value={details[key]} maxLength={max} placeholder={key === 'phone' ? '555-0101' : key === 'insurance_member_id' ? 'SAMPLE-1001' : undefined} onChange={(e) => setDetails({ ...details, [key]: e.target.value })} /></div>)}</div>
    <div className="space-y-1"><Label>Planned visit focus</Label><Select value={focus} onValueChange={setFocus}><SelectTrigger aria-label="Planned visit focus"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(VISIT_FOCUS).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent></Select></div>
    <div className="space-y-3 border-t pt-3"><div className="flex items-start gap-2"><Checkbox id="sample-ack" checked={ack} onCheckedChange={(v) => setAck(v === true)} /><Label htmlFor="sample-ack" className="text-sm leading-relaxed">I acknowledge this sample pre-visit form ({CHECKIN_ACK}). This is not medical consent or a legal agreement, and does not confirm arrival.</Label></div><div className="flex items-start gap-2"><Checkbox id="fictional-checkin" checked={fictional} onCheckedChange={(v) => setFictional(v === true)} /><Label htmlFor="fictional-checkin" className="text-sm leading-relaxed">Every detail is made up for this test patient. No real person, contact information or insurance identifier is included.</Label></div></div>{action.error && <p role="alert" className="text-sm text-destructive">{action.error}</p>}<Button type="submit" disabled={action.busy}>{action.busy ? 'Submitting…' : 'Submit sample form'}</Button>
  </form>;
}