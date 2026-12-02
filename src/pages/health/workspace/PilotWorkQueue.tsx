import { useState } from 'react';
import { format } from 'date-fns';
import { ClipboardList, Plus, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { canWork, FOLLOWUP_LABELS, isFictionalPatient, overdueWork, WORK_LABELS, workRoles, type WorkKind } from '@/lib/clinical/pilot-flow';
import { useClinicTeam, memberName } from './PilotSchedule';
import { usePilotPrivacy } from './PilotPrivacy';
import { usePilotAction, usePilotQuery } from './usePilotFlow';
import type { Row } from './hc';

type Props = { clinicId: string; patients: Row[]; role: string | null; userId: string | null; onOpen: (patientId: string, kind: WorkKind, sourceId: string) => void };
export default function PilotWorkQueue({ clinicId, patients, role, userId, onOpen }: Props) {
  const queue = usePilotQuery('hc_pilot_work_queue', { _clinic: clinicId });
  const team = useClinicTeam(clinicId);
  const { name } = usePilotPrivacy();
  const [filter, setFilter] = useState('open');
  const [kind, setKind] = useState('all');
  const [person, setPerson] = useState('all');
  const [adding, setAdding] = useState(false);
  const byPatient = new Map(patients.filter(isFictionalPatient).map((p) => [p.id, p]));
  const eligible = queue.rows.filter((w) => canWork(role, w.kind) && byPatient.has(w.patient_id));
  const rows = eligible.filter((w) => (kind === 'all' || w.kind === kind) && (person === 'all' || (person === 'mine' ? w.assigned_to === userId : person === 'unassigned' ? !w.assigned_to : w.assigned_to === person))
    && (filter === 'all' || (filter === 'done' ? w.source_status === 'done' : filter === 'overdue' ? overdueWork(w.due_at, w.source_status) : w.source_status !== 'done')));
  return <section className="space-y-4" aria-label="Visit-completion work queue">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="flex items-center gap-2 text-xl font-semibold"><ClipboardList className="h-5 w-5 text-mansagold" />Visit-completion work queue</h2><p className="mt-1 text-sm text-muted-foreground">Fictional patients · {eligible.filter((w) => w.source_status !== 'done').length} open · {eligible.filter((w) => overdueWork(w.due_at, w.source_status)).length} overdue</p></div>
      <div className="flex gap-2"><Button variant="outline" size="icon" aria-label="Refresh work queue" disabled={queue.loading} onClick={() => void queue.reload()}><RefreshCw className="h-4 w-4" /></Button>{canWork(role, 'followup') && <Button variant="outline" onClick={() => setAdding(!adding)}><Plus className="mr-1 h-4 w-4" />Follow-up task</Button>}</div>
    </header>
    <div className="grid gap-2 sm:grid-cols-3">
      <Select value={filter} onValueChange={setFilter}><SelectTrigger aria-label="Work status"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="open">Open work</SelectItem><SelectItem value="overdue">Overdue</SelectItem><SelectItem value="done">Completed follow-ups</SelectItem><SelectItem value="all">All work</SelectItem></SelectContent></Select>
      <Select value={kind} onValueChange={setKind}><SelectTrigger aria-label="Work type"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All task types</SelectItem>{Object.entries(WORK_LABELS).filter(([k]) => canWork(role, k as WorkKind)).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent></Select>
      <Select value={person} onValueChange={setPerson}><SelectTrigger aria-label="Assigned person"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Everyone</SelectItem><SelectItem value="mine">Assigned to me</SelectItem><SelectItem value="unassigned">Unassigned</SelectItem>{team.map((m) => <SelectItem key={m.user_id} value={m.user_id}>{memberName(m)}</SelectItem>)}</SelectContent></Select>
    </div>
    {adding && <FollowupForm clinicId={clinicId} patients={[...byPatient.values()]} team={team} onSaved={async () => { await queue.reload(); setAdding(false); }} />}
    {queue.error && <p role="alert" className="text-sm text-destructive">{queue.error}</p>}
    {queue.loading ? <p role="status" className="text-sm text-muted-foreground">Loading work…</p> : !queue.error && rows.length === 0 ? <p className="border-y py-8 text-sm text-muted-foreground">No work matches these filters.</p> : <div className="divide-y border-y">{rows.map((w) => <WorkItem key={`${w.kind}:${w.source_id}:${w.work_updated_at ?? ''}`} item={w} clinicId={clinicId} team={team} patientName={name(byPatient.get(w.patient_id))} onOpen={() => onOpen(w.patient_id, w.kind, w.source_id)} onSaved={queue.reload} />)}</div>}
  </section>;
}

function WorkItem({ item: w, clinicId, team, patientName, onOpen, onSaved }: { item: Row; clinicId: string; team: Row[]; patientName: string; onOpen: () => void; onSaved: () => Promise<unknown> }) {
  const [editing, setEditing] = useState(false);
  const [assignee, setAssignee] = useState(w.assigned_to ?? 'none');
  const [due, setDue] = useState(w.due_at ? format(new Date(w.due_at), "yyyy-MM-dd'T'HH:mm") : '');
  const action = usePilotAction();
  const save = (done = w.source_status === 'done') => action.run('hc_pilot_assign_work', { _clinic: clinicId, _patient: w.patient_id, _kind: w.kind, _source: w.source_id, _assignee: assignee === 'none' ? null : assignee, _due: due ? new Date(due).toISOString() : null, _expected: w.work_updated_at, _label: w.kind === 'followup' ? w.title : null, _done: done }, async () => { await onSaved(); setEditing(false); toast.success('Work assignment saved'); });
  return <article className="space-y-3 py-4">
    <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0 space-y-1"><div className="flex flex-wrap items-center gap-2"><h3 className="font-medium">{w.title}</h3><Badge variant={overdueWork(w.due_at, w.source_status) ? 'destructive' : 'outline'}>{overdueWork(w.due_at, w.source_status) ? 'Overdue' : w.source_status === 'done' ? 'Done' : 'Open'}</Badge></div><p className="text-sm text-muted-foreground">{patientName} · {memberName(team.find((m) => m.user_id === w.assigned_to)) === 'Unknown' ? 'Unassigned' : memberName(team.find((m) => m.user_id === w.assigned_to))} · {w.due_at ? format(new Date(w.due_at), 'MMM d, h:mm a') : 'No due date'}</p><p className="text-xs text-muted-foreground">{WORK_LABELS[w.kind as WorkKind]} · source: {w.source_status}</p></div><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={onOpen}>Open {w.kind === 'claim' || w.kind === 'billing_note' ? 'billing' : 'chart'}</Button><Button size="sm" variant="ghost" onClick={() => setEditing(!editing)}>Assign / due date</Button>{w.kind === 'followup' && <Button size="sm" variant="outline" disabled={action.busy} onClick={() => void save(w.source_status !== 'done')}>{w.source_status === 'done' ? 'Reopen' : 'Complete follow-up'}</Button>}</div></div>
    {editing && <div className="flex flex-wrap items-end gap-3"><div className="min-w-0 flex-1 space-y-1"><Label>Responsible person</Label><Select value={assignee} onValueChange={setAssignee}><SelectTrigger aria-label="Task responsible person"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Unassigned</SelectItem>{team.filter((m) => workRoles(w.kind).includes(m.role)).map((m) => <SelectItem key={m.user_id} value={m.user_id}>{memberName(m)}</SelectItem>)}</SelectContent></Select></div><div className="space-y-1"><Label htmlFor={`due-${w.source_id}`}>Due date</Label><Input id={`due-${w.source_id}`} type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} /></div><Button size="sm" disabled={action.busy} onClick={() => void save()}>{action.busy ? 'Saving…' : 'Save assignment'}</Button></div>}
    {action.error && <p role="alert" className="text-sm text-destructive">{action.error}</p>}
  </article>;
}

function FollowupForm({ clinicId, patients, team, onSaved }: { clinicId: string; patients: Row[]; team: Row[]; onSaved: () => Promise<void> }) {
  const { name } = usePilotPrivacy();
  const [pid, setPid] = useState('');
  const [label, setLabel] = useState<string>(FOLLOWUP_LABELS[0]);
  const [assignee, setAssignee] = useState('none');
  const [due, setDue] = useState('');
  const action = usePilotAction();
  return <form className="space-y-3 border-y py-4" onSubmit={(e) => { e.preventDefault(); if (!pid) { action.setError('Choose a fictional patient.'); return; } void action.run('hc_pilot_assign_work', { _clinic: clinicId, _patient: pid, _kind: 'followup', _source: null, _assignee: assignee === 'none' ? null : assignee, _due: due ? new Date(due).toISOString() : null, _label: label }, async () => { await onSaved(); toast.success('Follow-up task saved'); }); }}>
    <h3 className="font-medium">New follow-up task</h3><div className="grid gap-3 sm:grid-cols-2"><Select value={pid} onValueChange={setPid}><SelectTrigger aria-label="Follow-up test patient"><SelectValue placeholder="Choose test patient" /></SelectTrigger><SelectContent>{patients.map((p) => <SelectItem key={p.id} value={p.id}>{name(p)}</SelectItem>)}</SelectContent></Select><Select value={label} onValueChange={setLabel}><SelectTrigger aria-label="Follow-up action"><SelectValue /></SelectTrigger><SelectContent>{FOLLOWUP_LABELS.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}</SelectContent></Select><Select value={assignee} onValueChange={setAssignee}><SelectTrigger aria-label="Follow-up responsible person"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Unassigned</SelectItem>{team.filter((m) => workRoles('followup').includes(m.role)).map((m) => <SelectItem key={m.user_id} value={m.user_id}>{memberName(m)}</SelectItem>)}</SelectContent></Select><Input type="datetime-local" aria-label="Follow-up due date" value={due} onChange={(e) => setDue(e.target.value)} /></div>{action.error && <p role="alert" className="text-sm text-destructive">{action.error}</p>}<Button type="submit" disabled={action.busy}>{action.busy ? 'Saving…' : 'Save follow-up'}</Button>
  </form>;
}