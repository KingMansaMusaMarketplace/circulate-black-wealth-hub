import React, { useMemo, useState } from 'react';
import { AlertTriangle, BarChart3, CheckCircle2, Copy, FileText, Inbox, Timer } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatCents } from '@/lib/clinical/practice-billing';
import {
  DENIAL_NEXT_STEP, RCM_NOTICE, agingSummary, appealTracker, billingReport, classifyDenial, denialCarc, denialLabel, draftAppealLetter, prebillScrub, scrubBlocks,
} from '@/lib/clinical/rcm';
import { filingAlerts } from '@/lib/clinical/rcm-front';
import type { Row } from './hc';

type Props = { claims: Row[]; visits: Row[]; patientName: (patientId: string) => string; clinicName?: string; onOpen: (id: string) => void };

/** Revenue desk: unpaid-money aging, denial work queue and appeal-letter drafts. */
export default function PilotRevenueDesk({ claims, visits, patientName, clinicName, onOpen }: Props) {
  const [letterFor, setLetterFor] = useState<string | null>(null);
  const aging = useMemo(() => agingSummary(claims as never[], new Date()), [claims]);
  const appeals = useMemo(() => new Map(appealTracker(claims as never[], new Date()).map((a) => [a.id, a])), [claims]);
  const report = useMemo(() => billingReport(claims as never[]), [claims]);
  const deadlines = useMemo(() => filingAlerts(claims as never[], new Date()), [claims]);
  const claimById = useMemo(() => new Map(claims.map((c) => [c.id, c])), [claims]);
  const denied = claims.filter((c) => c.status === 'practice_denied');
  const visitByNote = useMemo(() => new Map(visits.map((v) => [v.note_id, v])), [visits]);
  const letterClaim = denied.find((c) => c.id === letterFor);
  const letter = letterClaim ? draftAppealLetter({
    claim: letterClaim as never, assessment: visitByNote.get(letterClaim.visit_note_id)?.assessment, patientName: patientName(letterClaim.patient_id), clinicName, today: new Date(),
  }) : '';
  const copy = async () => { try { await navigator.clipboard.writeText(letter); toast.success('Appeal draft copied'); } catch { toast.error('Could not copy — select the text instead.'); } };

  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Inbox className="h-4 w-4" />Kayla revenue desk</CardTitle>
        <p className="text-xs text-muted-foreground">{RCM_NOTICE}</p></CardHeader>
      <CardContent className="space-y-5">
        <section aria-label="Unpaid money by age">
          <h3 className="mb-2 flex items-center gap-2 text-sm font-medium"><Timer className="h-4 w-4" />Unpaid money by age</h3>
          <div className="grid gap-2 sm:grid-cols-5">{aging.map((b) => (
            <div key={b.label} className="rounded-md border p-2"><div className="text-xs text-muted-foreground">{b.label}</div>
              <div className="font-semibold">{formatCents(b.cents)}</div><div className="text-xs text-muted-foreground">{b.count} claim{b.count === 1 ? '' : 's'}</div></div>
          ))}</div>
        </section>
        <section aria-label="Billing reports" className="space-y-2">
          <h3 className="flex items-center gap-2 text-sm font-medium"><BarChart3 className="h-4 w-4" />Billing reports</h3>
          {report.sentCount === 0 ? <p className="text-sm text-muted-foreground">No claims marked sent yet. Reports fill in as you record sent, paid and denied claims.</p> : (<>
            <div className="grid gap-2 sm:grid-cols-4">{[
              ['Clean-claim rate', report.cleanClaimRate == null ? '—' : `${report.cleanClaimRate}%`, `${report.paidCount} paid of ${report.paidCount + report.deniedCount} answered`],
              ['Denial rate', report.denialRate == null ? '—' : `${report.denialRate}%`, `${report.deniedCount} denied`],
              ['Collected vs charges', report.collectionRate == null ? '—' : `${report.collectionRate}%`, `${formatCents(report.collectedCents)} of ${formatCents(report.chargesCents)}`],
              ['Average days to paid', report.avgDaysToPaid == null ? '—' : `${report.avgDaysToPaid}`, 'from marked sent to paid'],
            ].map(([t, v, sub]) => (
              <div key={t} className="rounded-md border p-2"><div className="text-xs text-muted-foreground">{t}</div><div className="font-semibold">{v}</div><div className="text-xs text-muted-foreground">{sub}</div></div>
            ))}</div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-md border p-2 text-sm"><div className="mb-1 text-xs font-medium text-muted-foreground">By insurer</div>
                {report.payers.map((p) => <div key={p.payer} className="flex justify-between"><span>{p.payer}</span><span className="text-muted-foreground">{p.sent} sent · {p.denialRate == null ? 'no answers yet' : `${p.denialRate}% denied`}</span></div>)}</div>
              <div className="rounded-md border p-2 text-sm"><div className="mb-1 text-xs font-medium text-muted-foreground">Denials by reason</div>
                {report.reasons.length === 0 ? <span className="text-muted-foreground">No denials</span> : report.reasons.map((r) => <div key={r.key} className="flex justify-between"><span>{r.label}</span><span className="text-muted-foreground">{r.count}</span></div>)}</div>
            </div>
            <p className="text-xs text-muted-foreground">Practice numbers from test-patient claims only — not real financial results.</p>
          </>)}
        </section>
        <section aria-label="Filing deadlines" className="space-y-2">
          <h3 className="text-sm font-medium">Filing deadlines</h3>
          {deadlines.length === 0 ? <p className="text-sm text-muted-foreground">No unsent claims near the insurer’s filing deadline.</p>
            : deadlines.map((d) => { const c = claimById.get(d.id)!; return (
              <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 p-2 text-sm">
                <span><b>{patientName(c.patient_id)}</b> · {c.service_date} · {c.payer_name} — {d.daysLeft < 0 ? `${-d.daysLeft} day(s) past` : `${d.daysLeft} day(s) left on`} the typical {d.limit}-day limit</span>
                <Button size="sm" variant="outline" onClick={() => onOpen(d.id)}>Open claim</Button></div>); })}
          <p className="text-xs text-muted-foreground">Typical limits: Medicare 365 days, Medicaid 180, others 90. Your insurer contracts set the real limit.</p>
        </section>
        <section aria-label="Denial work queue" className="space-y-2">
          <h3 className="text-sm font-medium">Denial work queue</h3>
          {denied.length === 0 ? <p className="text-sm text-muted-foreground">No denied claims. Denials you record appear here sorted by type.</p>
            : denied.map((c) => {
              const k = classifyDenial(c.denial_reason);
              return (
                <div key={c.id} className="flex flex-wrap items-start justify-between gap-2 rounded-md border p-3 text-sm">
                  <div className="space-y-1"><div><b>{patientName(c.patient_id)}</b> · {c.service_date} · {c.payer_name} · {formatCents(c.total_cents)}</div>
                    <div className="flex flex-wrap items-center gap-2"><Badge variant="destructive">{denialLabel(k)}</Badge><span className="text-xs text-muted-foreground">{denialCarc(k)} · “{c.denial_reason}”</span>
                      {(() => { const a = appeals.get(c.id); return a ? <Badge variant={a.level === 'ok' ? 'outline' : 'destructive'}>{a.daysLeft < 0 ? `Appeal window passed ${-a.daysLeft} day(s) ago` : `${a.daysLeft} day(s) left to appeal`}</Badge> : null; })()}</div>
                    <p className="text-xs">Next step: {DENIAL_NEXT_STEP[k]}</p></div>
                  <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => onOpen(c.id)}>Open claim</Button>
                    <Button size="sm" onClick={() => setLetterFor(letterFor === c.id ? null : c.id)}><FileText className="mr-1 h-4 w-4" />{letterFor === c.id ? 'Hide appeal' : 'Draft appeal letter'}</Button></div>
                </div>
              );
            })}
          {denied.length > 0 && <p className="text-xs text-muted-foreground">Typical appeal windows from the denial date: Medicare 120 days, Medicaid 90, others 180. Your insurer contracts set the real limit.</p>}
          {letterClaim && (
            <div className="space-y-2 rounded-md border border-mansagold/40 bg-mansagold/5 p-3">
              <p className="flex gap-2 text-xs text-muted-foreground"><AlertTriangle className="h-4 w-4 shrink-0 text-mansagold" />Draft only. It quotes the signed assessment word for word — the doctor reviews, edits and signs it. Nothing is sent.</p>
              <pre aria-label="Appeal letter draft" className="max-h-96 overflow-auto whitespace-pre-wrap rounded bg-background p-3 text-xs">{letter}</pre>
              <Button size="sm" variant="outline" onClick={() => void copy()}><Copy className="mr-1 h-4 w-4" />Copy draft</Button>
            </div>
          )}
        </section>
      </CardContent>
    </Card>
  );
}

/** Pre-billing check shown inside a draft claim. */
export function PrebillChecks({ claim, visit }: { claim: Parameters<typeof prebillScrub>[0]; visit: Row | undefined }) {
  const findings = prebillScrub(claim, visit);
  return (
    <section aria-label="Pre-billing check" className="space-y-1 rounded-md border p-3">
      <h3 className="text-sm font-medium">Pre-billing check</h3>
      {findings.length === 0 ? <p className="flex items-center gap-1 text-sm text-emerald-600"><CheckCircle2 className="h-4 w-4" />No common denial problems found.</p>
        : <ul className="space-y-1 text-sm">{findings.map((f) => (
          <li key={f.id} className={f.level === 'block' ? 'text-destructive' : 'text-muted-foreground'}>{f.level === 'block' ? 'Must fix: ' : 'Check: '}{f.message}</li>
        ))}</ul>}
      {scrubBlocks(findings) && <p className="text-xs text-muted-foreground">Fix the “Must fix” items before marking ready.</p>}
    </section>
  );
}
