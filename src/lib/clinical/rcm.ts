// 1325 Revenue Desk: native pre-billing checks, denial work queue, appeal-letter drafts and
// accounts-receivable aging for pilot practice claims. Runs entirely in the browser on rows the
// caller can already read: nothing is sent to an insurer, no codes are suggested, and appeal
// letters only quote the signed note word for word. The doctor reviews, edits and signs any letter.
import { claimTotalCents, formatCents, normalizeDx, type ClaimLine } from './practice-billing';

export const RCM_NOTICE =
  'Practice revenue desk. Checks and appeal letters are drafts built from your own saved claim and the doctor’s signed note — nothing is sent to an insurer, and 1325 never suggests codes. A licensed clinician reviews and signs every appeal.';
export const APPEAL_STAMP = 'DRAFT — PRACTICE REHEARSAL, NOT SENT';

export type ScrubLevel = 'block' | 'warn';
export type ScrubFinding = { id: string; level: ScrubLevel; message: string };
type ClaimLike = { payer_name?: string | null; member_id?: string | null; diagnosis_codes?: string[] | null; lines?: ClaimLine[] | null };
type VisitLike = { assessment?: string | null; signer_email?: string | null } | null | undefined;

/** Pre-billing scrub: problems insurers commonly deny for, found before the claim is marked ready. */
export function prebillScrub(claim: ClaimLike, visit: VisitLike): ScrubFinding[] {
  const out: ScrubFinding[] = [];
  const dx = normalizeDx(claim.diagnosis_codes ?? []);
  const lines = claim.lines ?? [];
  const selfPay = /^self[\s-]?pay$/i.test((claim.payer_name ?? '').trim());
  if (!visit) out.push({ id: 'no-signed-note', level: 'block', message: 'No signed visit note found for this claim.' });
  else if ((visit.assessment ?? '').trim().length < 2) out.push({ id: 'no-assessment', level: 'block', message: 'The signed note has no assessment to support medical necessity.' });
  if (dx.length === 0) out.push({ id: 'no-dx', level: 'block', message: 'Add at least one diagnosis code.' });
  if (lines.length === 0) out.push({ id: 'no-lines', level: 'block', message: 'Add at least one charge line.' });
  if (!selfPay && !(claim.member_id ?? '').trim()) out.push({ id: 'no-member', level: 'warn', message: 'Member ID is missing — a common reason for “missing information” denials.' });
  lines.forEach((l, i) => {
    if (!l.dx_pointers?.length) out.push({ id: `line-${i}-dx`, level: 'block', message: `Charge line ${i + 1} is not linked to a diagnosis.` });
    if (l.charge_cents === 0) out.push({ id: `line-${i}-zero`, level: 'warn', message: `Charge line ${i + 1} has a $0 charge.` });
  });
  const seen = new Set<string>();
  lines.forEach((l, i) => {
    const key = `${l.code}|${l.modifier ?? ''}`;
    if (seen.has(key)) out.push({ id: `line-${i}-dup`, level: 'warn', message: `Charge line ${i + 1} repeats an earlier code — duplicate lines are often denied.` });
    seen.add(key);
  });
  const used = new Set(lines.flatMap((l) => l.dx_pointers ?? []));
  dx.forEach((d, i) => { if (lines.length && !used.has(i + 1)) out.push({ id: `dx-${i}-unused`, level: 'warn', message: `Diagnosis ${d} is not linked to any charge line.` }); });
  return out;
}
export const scrubBlocks = (f: ScrubFinding[]) => f.some((x) => x.level === 'block');

/** Common insurer denial categories, keyed to standard claim adjustment reason codes (CARC). */
export const DENIAL_CATEGORIES = [
  { key: 'necessity', carc: 'CO-50', label: 'Medical necessity', words: /necess|not covered|co-?50\b/i, appealable: true },
  { key: 'missing_info', carc: 'CO-16', label: 'Missing or invalid information', words: /missing|invalid|incomplete|member id|co-?16\b/i, appealable: false },
  { key: 'prior_auth', carc: 'CO-197', label: 'Prior authorization', words: /prior auth|pre-?auth|authori[sz]ation|co-?197\b/i, appealable: true },
  { key: 'coding', carc: 'CO-11 / CO-4', label: 'Coding or modifier', words: /modifier|diagnosis.*(inconsist|mismatch)|co-?(11|4)\b/i, appealable: false },
  { key: 'duplicate', carc: 'CO-18', label: 'Duplicate claim', words: /duplicate|co-?18\b/i, appealable: false },
  { key: 'timely', carc: 'CO-29', label: 'Filing deadline passed', words: /timely|late|deadline|co-?29\b/i, appealable: true },
] as const;
export type DenialCategoryKey = (typeof DENIAL_CATEGORIES)[number]['key'] | 'other';
export const DENIAL_NEXT_STEP: Record<DenialCategoryKey, string> = {
  necessity: 'Draft an appeal quoting the doctor’s signed assessment.',
  missing_info: 'Fix the missing details and resend — no appeal needed.',
  prior_auth: 'Check whether authorization was obtained; appeal with the visit details if it was.',
  coding: 'Have the doctor or biller review the codes, then fix and resend.',
  duplicate: 'Confirm the earlier claim was paid; void this one if so.',
  timely: 'Appeal only with proof the claim was sent on time.',
  other: 'Read the insurer’s reason and decide whether to fix or appeal.',
};

export function classifyDenial(reason: string | null | undefined): DenialCategoryKey {
  const r = reason ?? '';
  return DENIAL_CATEGORIES.find((c) => c.words.test(r))?.key ?? 'other';
}
export const denialLabel = (k: DenialCategoryKey) => DENIAL_CATEGORIES.find((c) => c.key === k)?.label ?? 'Other';
export const denialCarc = (k: DenialCategoryKey) => DENIAL_CATEGORIES.find((c) => c.key === k)?.carc ?? '—';

export const AGING_BUCKETS = ['0–30 days', '31–60 days', '61–90 days', '91–120 days', '120+ days'] as const;
export function agingBucket(fromIso: string | null | undefined, now: Date): number {
  if (!fromIso) return 0;
  const days = Math.floor((now.getTime() - new Date(fromIso).getTime()) / 86_400_000);
  if (days <= 30) return 0; if (days <= 60) return 1; if (days <= 90) return 2; if (days <= 120) return 3; return 4;
}
type AgingRow = { status: string; total_cents: number | null; submitted_at?: string | null; service_date?: string | null };
/** Unpaid money (sent or denied, not void/paid) by age since it was marked sent (or the visit date). */
export function agingSummary(claims: AgingRow[], now: Date) {
  const cents = [0, 0, 0, 0, 0]; const counts = [0, 0, 0, 0, 0];
  for (const c of claims) {
    if (c.status !== 'practice_submitted' && c.status !== 'practice_denied') continue;
    const b = agingBucket(c.submitted_at ?? c.service_date, now);
    cents[b] += Number(c.total_cents ?? 0); counts[b] += 1;
  }
  return AGING_BUCKETS.map((label, i) => ({ label, cents: cents[i], count: counts[i] }));
}

export type AppealInput = {
  claim: { service_date: string; payer_name: string; member_id?: string | null; diagnosis_codes?: string[] | null; lines?: ClaimLine[] | null; denial_reason?: string | null };
  assessment: string | null | undefined; patientName: string; clinicName?: string | null; today: Date;
};
/** Appeal letter draft. Quotes the signed assessment verbatim; never adds clinical facts. */
export function draftAppealLetter(a: AppealInput): string {
  const cat = classifyDenial(a.claim.denial_reason);
  const lines = a.claim.lines ?? [];
  const dx = normalizeDx(a.claim.diagnosis_codes ?? []);
  const assessment = (a.assessment ?? '').trim();
  const services = lines.map((l, i) => `  ${i + 1}. ${l.code}${l.modifier ? `-${l.modifier}` : ''} × ${l.units} — ${formatCents(l.units * l.charge_cents)}`).join('\n') || '  (no charge lines recorded)';
  return [
    APPEAL_STAMP, '',
    a.today.toISOString().slice(0, 10), '',
    `To: ${a.claim.payer_name} — Appeals Department`,
    `From: ${a.clinicName || 'The clinic'}`,
    `Re: Request for reconsideration — ${a.patientName}, date of service ${a.claim.service_date}`,
    `Member ID: ${a.claim.member_id || '[clinic to supply]'}`,
    `Denial reason given: ${a.claim.denial_reason || '[not recorded]'} (${denialLabel(cat)}, ${denialCarc(cat)})`, '',
    'To whom it may concern,', '',
    `We respectfully ask you to reconsider the denial of the claim above. The services billed were:`, services,
    `Total billed: ${formatCents(claimTotalCents(lines))}. Diagnosis codes: ${dx.join(', ') || '[none recorded]'}.`, '',
    assessment ? 'The treating clinician’s signed assessment for this visit states, word for word:' : 'The signed note has no assessment recorded. [Clinician to add supporting documentation.]',
    ...(assessment ? [`  “${assessment}”`] : []), '',
    'Based on this documentation, the services were medically necessary for this patient. A copy of the signed visit note is enclosed.', '',
    'Sincerely,', '', '[Treating clinician signature]', '[Name, credentials, NPI — clinic to supply]',
  ].join('\n');
}

// ---- Phase 3: payment posting (mirrors hc_pilot_claim_postings_validate) ----
export const POSTING_KINDS = ['insurer_payment', 'write_off', 'patient_responsibility', 'patient_payment'] as const;
export type PostingKind = (typeof POSTING_KINDS)[number];
export const POSTING_LABELS: Record<PostingKind, string> = {
  insurer_payment: 'Insurer payment', write_off: 'Contract write-off', patient_responsibility: 'Patient owes (copay / deductible)', patient_payment: 'Patient payment',
};
type Posting = { kind: string; amount_cents: number | null };
/** Balance math: insurer payments, write-offs and patient share settle the claim; patient payments settle the patient share. */
export function postingSummary(totalCents: number, postings: Posting[]) {
  const sum = (k: PostingKind) => postings.filter((p) => p.kind === k).reduce((t, p) => t + Number(p.amount_cents ?? 0), 0);
  const insurer = sum('insurer_payment'); const writeOff = sum('write_off'); const patientOwes = sum('patient_responsibility'); const patientPaid = sum('patient_payment');
  return { insurer, writeOff, patientOwes, patientPaid,
    insurerBalance: Math.max(totalCents - insurer - writeOff - patientOwes, 0), patientBalance: Math.max(patientOwes - patientPaid, 0) };
}
export function validatePosting(kind: PostingKind, cents: number | null, totalCents: number, postings: Posting[], note: string): string | null {
  if (cents === null || cents < 1 || cents > 10_000_000) return 'Amount must be between $0.01 and $100,000.';
  if (note.trim().length > 200) return 'Note is too long (200 characters max).';
  if (/\d{3}-\d{2}-\d{4}/.test(note)) return 'Social Security numbers are not allowed.';
  const s = postingSummary(totalCents, postings);
  if (kind !== 'patient_payment' && cents > s.insurerBalance) return `That is more than the ${formatCents(s.insurerBalance)} still open on the claim.`;
  if (kind === 'patient_payment' && cents > s.patientBalance) return `That is more than the ${formatCents(s.patientBalance)} the patient owes.`;
  return null;
}

// ---- Billing reports (computed in the browser from practice claims; nothing saved) ----
type ReportRow = { status: string; payer_name?: string | null; total_cents: number | null; paid_cents?: number | null; submitted_at?: string | null; closed_at?: string | null; denial_reason?: string | null };
const DAY = 86_400_000;
const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) : null);
/** Clean-claim rate = paid ÷ (paid + denied); collections = paid money ÷ charges sent; days to paid = sent → closed. */
export function billingReport(claims: ReportRow[]) {
  const sent = claims.filter((c) => ['practice_submitted', 'practice_paid', 'practice_denied'].includes(c.status));
  const paid = sent.filter((c) => c.status === 'practice_paid');
  const denied = sent.filter((c) => c.status === 'practice_denied');
  const charges = sent.reduce((s, c) => s + Number(c.total_cents ?? 0), 0);
  const collected = paid.reduce((s, c) => s + Number(c.paid_cents ?? 0), 0);
  const days = paid.filter((c) => c.submitted_at && c.closed_at)
    .map((c) => Math.max(0, Math.round((Date.parse(c.closed_at!) - Date.parse(c.submitted_at!)) / DAY)));
  const byPayer = new Map<string, { payer: string; sent: number; paid: number; denied: number }>();
  for (const c of sent) {
    const p = (c.payer_name || 'Unknown').trim();
    const r = byPayer.get(p) ?? { payer: p, sent: 0, paid: 0, denied: 0 };
    r.sent++; if (c.status === 'practice_paid') r.paid++; if (c.status === 'practice_denied') r.denied++;
    byPayer.set(p, r);
  }
  const byReason = new Map<DenialCategoryKey, number>();
  for (const c of denied) { const k = classifyDenial(c.denial_reason); byReason.set(k, (byReason.get(k) ?? 0) + 1); }
  return {
    sentCount: sent.length, paidCount: paid.length, deniedCount: denied.length,
    cleanClaimRate: pct(paid.length, paid.length + denied.length),
    denialRate: pct(denied.length, paid.length + denied.length),
    chargesCents: charges, collectedCents: collected, collectionRate: pct(collected, charges),
    avgDaysToPaid: days.length ? Math.round(days.reduce((a, b) => a + b, 0) / days.length) : null,
    payers: [...byPayer.values()].map((r) => ({ ...r, denialRate: pct(r.denied, r.paid + r.denied) })).sort((a, b) => b.sent - a.sent),
    reasons: [...byReason.entries()].map(([key, count]) => ({ key, label: denialLabel(key), count })).sort((a, b) => b.count - a.count),
  };
}

// ---- Appeal tracking + patient statements (browser-only; nothing saved or sent) ----
/** Typical first-level appeal windows: Medicare 120 days, Medicaid 90, others 180. Contracts set the real limit. */
export function appealLimitDays(payer: string | null | undefined): number {
  if (/medicare/i.test(payer ?? '')) return 120;
  if (/medicaid/i.test(payer ?? '')) return 90;
  return 180;
}
type DeniedRow = { id: string; status: string; payer_name?: string | null; closed_at?: string | null; updated_at?: string | null };
/** Denied claims with days left to appeal (from the recorded denial date), most urgent first. */
export function appealTracker(claims: DeniedRow[], now: Date) {
  return claims.filter((c) => c.status === 'practice_denied' && (c.closed_at || c.updated_at)).map((c) => {
    const limit = appealLimitDays(c.payer_name);
    const since = Math.floor((now.getTime() - Date.parse((c.closed_at || c.updated_at)!)) / DAY);
    const daysLeft = limit - since;
    return { id: c.id, limit, daysLeft, level: daysLeft < 0 ? 'past' as const : daysLeft <= 14 ? 'urgent' as const : 'ok' as const };
  }).sort((a, b) => a.daysLeft - b.daysLeft);
}
export const STATEMENT_STAMP = 'PRACTICE STATEMENT — TEST PATIENT, NOT A REAL BILL';
export function patientStatement(a: { clinicName?: string; patientName: string; serviceDate: string; payer: string; totalCents: number; postings: Posting[]; today: Date }): string {
  const s = postingSummary(a.totalCents, a.postings);
  return [STATEMENT_STAMP, '', a.clinicName || 'Your clinic', `Statement date: ${a.today.toISOString().slice(0, 10)}`, '',
    `Patient: ${a.patientName}`, `Visit date: ${a.serviceDate}`, `Insurance: ${a.payer}`, '',
    `Charges: ${formatCents(a.totalCents)}`, `Insurance paid: ${formatCents(s.insurer)}`, `Insurance adjustment: ${formatCents(s.writeOff)}`,
    `Your share (copay / deductible): ${formatCents(s.patientOwes)}`, `You paid: ${formatCents(s.patientPaid)}`, '',
    `AMOUNT YOU OWE: ${formatCents(s.patientBalance)}`, '', 'Questions about this bill? Call the clinic front desk.'].join('\n');
}
