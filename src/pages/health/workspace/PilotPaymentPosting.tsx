import React, { useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { dollarsToCents, formatCents, type ClaimLine } from '@/lib/clinical/practice-billing';
import { POSTING_KINDS, POSTING_LABELS, patientStatement, postingSummary, validatePosting, type PostingKind } from '@/lib/clinical/rcm';
import { db, Row, useRows } from './hc';
import DataLoadErrors from './DataLoadErrors';

/** Phase 3: record insurer payments, write-offs and patient share per claim (append-only, nothing sent). */
export default function PilotPaymentPosting({ claim: c, clinicId, patientName = 'Test patient', clinicName }: { claim: Row; clinicId: string; patientName?: string; clinicName?: string }) {
  const [showStatement, setShowStatement] = useState(false);
  const postings = useRows('hc_pilot_claim_postings', clinicId, { order: 'created_at', asc: true, eq: ['claim_id', c.id] });
  const total = Number(c.total_cents ?? 0);
  const s = useMemo(() => postingSummary(total, postings.rows as never[]), [total, postings.rows]);
  const lines = (c.lines ?? []) as ClaimLine[];
  const [kind, setKind] = useState<PostingKind>('insurer_payment');
  const [line, setLine] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const canPost = ['practice_submitted', 'practice_paid', 'practice_denied'].includes(c.status);

  const save = async () => {
    if (busy.current) return;
    const cents = dollarsToCents(amount);
    const p = validatePosting(kind, cents, total, postings.rows as never[], note);
    if (p) { setError(p); return; }
    busy.current = true; setSaving(true); setError('');
    try {
      const { data, error: e } = await db.from('hc_pilot_claim_postings').insert({
        clinic_id: clinicId, claim_id: c.id, kind, amount_cents: cents, line_index: line === '' ? null : Number(line), note: note.trim() || null,
        created_by: (await db.auth.getUser()).data?.user?.id,
      }).select('id').single();
      if (e) throw new Error(e.message);
      if (!data?.id) throw new Error('The entry could not be confirmed as saved. Refresh before trying again.');
      toast.success('Entry posted (practice)'); setAmount(''); setNote(''); await postings.reload();
    } catch (e) { setError(e instanceof Error ? e.message : 'Entry could not be saved.'); }
    finally { busy.current = false; setSaving(false); }
  };

  const statement = showStatement ? patientStatement({ clinicName, patientName, serviceDate: c.service_date, payer: c.payer_name, totalCents: total, postings: postings.rows as never[], today: new Date() }) : '';
  const copyStatement = async () => { try { await navigator.clipboard.writeText(statement); toast.success('Statement copied'); } catch { toast.error('Could not copy — select the text instead.'); } };

  return (
    <section aria-label="Payment posting" className="space-y-3 rounded-md border p-3">
      <h3 className="font-medium">Payment posting</h3>
      <p className="text-xs text-muted-foreground">Record what the insurer paid, the contract write-off and what the patient owes. Entries can’t be edited — post a new one to correct. Practice only; nothing is sent.</p>
      <DataLoadErrors sources={[postings]} />
      <div className="grid gap-2 text-sm sm:grid-cols-3">
        <div className="rounded border p-2"><div className="text-xs text-muted-foreground">Insurer paid · Write-off</div><b>{formatCents(s.insurer)} · {formatCents(s.writeOff)}</b></div>
        <div className="rounded border p-2"><div className="text-xs text-muted-foreground">Still open on claim</div><b>{formatCents(s.insurerBalance)}</b></div>
        <div className="rounded border p-2"><div className="text-xs text-muted-foreground">Patient still owes</div><b>{formatCents(s.patientBalance)}</b></div>
      </div>
      {postings.rows.length > 0 && (
        <Table><TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Entry</TableHead><TableHead>Line</TableHead><TableHead>Amount</TableHead><TableHead>Note</TableHead></TableRow></TableHeader>
          <TableBody>{postings.rows.map((p) => (
            <TableRow key={p.id}><TableCell>{format(new Date(p.created_at), 'MMM d, yyyy')}</TableCell><TableCell>{POSTING_LABELS[p.kind as PostingKind] ?? p.kind}</TableCell>
              <TableCell>{p.line_index === null ? 'Whole claim' : `${p.line_index + 1} · ${lines[p.line_index]?.code ?? ''}`}</TableCell><TableCell>{formatCents(p.amount_cents)}</TableCell><TableCell>{p.note ?? ''}</TableCell></TableRow>
          ))}</TableBody></Table>
      )}
      {canPost ? (
        <div className="grid items-end gap-2 sm:grid-cols-[14rem_10rem_8rem_1fr_auto]">
          <div className="space-y-1"><Label htmlFor="pp-kind">Entry type</Label>
            <select id="pp-kind" className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={kind} onChange={(e) => setKind(e.target.value as PostingKind)}>
              {POSTING_KINDS.map((k) => <option key={k} value={k}>{POSTING_LABELS[k]}</option>)}</select></div>
          <div className="space-y-1"><Label htmlFor="pp-line">Charge line</Label>
            <select id="pp-line" className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={line} onChange={(e) => setLine(e.target.value)}>
              <option value="">Whole claim</option>{lines.map((l, i) => <option key={i} value={i}>{i + 1} · {l.code}</option>)}</select></div>
          <div className="space-y-1"><Label htmlFor="pp-amt">Amount ($)</Label><Input id="pp-amt" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="80.00" /></div>
          <div className="space-y-1"><Label htmlFor="pp-note">Note</Label><Input id="pp-note" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Check #1024" /></div>
          <Button disabled={saving} onClick={() => void save()}>{saving ? 'Posting…' : 'Post entry'}</Button>
        </div>
      ) : <p className="text-xs text-muted-foreground">Payments can be posted after the claim is marked sent.</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {s.patientOwes > 0 && (
        <div className="space-y-2">
          <Button size="sm" variant="outline" onClick={() => setShowStatement((v) => !v)}>{showStatement ? 'Hide patient statement' : 'Patient statement'}</Button>
          {showStatement && (<>
            <pre aria-label="Patient statement" className="max-h-80 overflow-auto whitespace-pre-wrap rounded bg-muted p-3 text-xs">{statement}</pre>
            <div className="flex items-center gap-2"><Button size="sm" variant="outline" onClick={() => void copyStatement()}>Copy statement</Button>
              <span className="text-xs text-muted-foreground">Practice only — nothing is mailed, emailed or charged.</span></div>
          </>)}
        </div>
      )}
    </section>
  );
}
