// Front-end revenue cycle for the pilot: hand-recorded insurance checks, prior-authorization
// tracking, patient cost estimates and filing-deadline alerts. Mirrors hc_pilot_eligibility_validate
// and hc_pilot_prior_auths_validate. Nothing is sent to an insurer; estimates are never bills.
import { formatCents } from './practice-billing';

const SSN = /\d{3}-\d{2}-\d{4}/;
const textOk = (...t: (string | null | undefined)[]) => t.every((x) => !x || (x.length <= 200 && !SSN.test(x)));
const DAY = 86_400_000;
const daysBetween = (fromIso: string, now: Date) => Math.floor((now.getTime() - new Date(`${fromIso.slice(0, 10)}T00:00:00`).getTime()) / DAY);

export const ELIGIBILITY_METHODS = { phone: 'Called the insurer', payer_website: 'Insurer website', card_on_file: 'Insurance card only' } as const;
export type EligibilityMethod = keyof typeof ELIGIBILITY_METHODS;
export function validateEligibility(e: { payer_name: string; method: string; copay_cents: number | null; deductible_left_cents: number | null; reference?: string; note?: string }): string | null {
  if (e.payer_name.trim().length < 2) return 'Payer name is required.';
  if (!(e.method in ELIGIBILITY_METHODS)) return 'Choose how coverage was checked.';
  for (const v of [e.copay_cents, e.deductible_left_cents]) if (v !== null && (v < 0 || v > 10_000_000)) return 'Amounts must be between $0 and $100,000.';
  if (!textOk(e.payer_name, e.reference, e.note)) return 'Text must be 200 characters or less with no Social Security numbers.';
  return null;
}
/** A check older than 30 days should be redone before the next visit. */
export const eligibilityStale = (createdAt: string, now: Date) => now.getTime() - new Date(createdAt).getTime() > 30 * DAY;

export const PRIOR_AUTH_LABELS = { requested: 'Requested', approved: 'Approved', denied: 'Denied', expired: 'Expired' } as const;
export type PriorAuthStatus = keyof typeof PRIOR_AUTH_LABELS;
export function nextPriorAuthSteps(s: string): PriorAuthStatus[] {
  if (s === 'requested') return ['approved', 'denied'];
  if (s === 'approved') return ['expired'];
  return [];
}
export function validatePriorAuth(p: { payer_name: string; service: string; code?: string; auth_number?: string; note?: string; status: string }): string | null {
  if (p.payer_name.trim().length < 2) return 'Payer name is required.';
  if (p.service.trim().length < 2) return 'Describe the service that needs approval.';
  if (p.status === 'approved' && (p.auth_number ?? '').trim().length < 2) return 'Enter the authorization number the insurer gave you.';
  if (!textOk(p.payer_name, p.service, p.code, p.auth_number, p.note)) return 'Text must be 200 characters or less with no Social Security numbers.';
  return null;
}
type PA = { id: string; status: string; needed_by?: string | null; valid_through?: string | null };
/** Requests whose answer is due within 3 days (or overdue), and approvals ending within 7 days (or ended). */
export function priorAuthAlerts(rows: PA[], now: Date) {
  const out: { id: string; kind: 'due' | 'overdue' | 'ending' | 'ended'; days: number }[] = [];
  for (const r of rows) {
    if (r.status === 'requested' && r.needed_by) { const left = -daysBetween(r.needed_by, now); if (left < 0) out.push({ id: r.id, kind: 'overdue', days: -left }); else if (left <= 3) out.push({ id: r.id, kind: 'due', days: left }); }
    if (r.status === 'approved' && r.valid_through) { const left = -daysBetween(r.valid_through, now); if (left < 0) out.push({ id: r.id, kind: 'ended', days: -left }); else if (left <= 7) out.push({ id: r.id, kind: 'ending', days: left }); }
  }
  return out;
}

export type EstimateInput = { chargesCents: number; selfPay: boolean; copayCents: number; deductibleLeftCents: number; coinsurancePct: number };
/** Patient's expected share. Self-pay pays the full charge; insured pays copay + deductible + coinsurance on the rest. */
export function costEstimate(e: EstimateInput) {
  const charges = Math.max(0, Math.round(e.chargesCents));
  if (e.selfPay) return { patientCents: charges, insurerCents: 0 };
  const copay = Math.min(Math.max(0, e.copayCents), charges);
  const afterCopay = charges - copay;
  const deductible = Math.min(Math.max(0, e.deductibleLeftCents), afterCopay);
  const pct = Math.min(Math.max(0, e.coinsurancePct), 100);
  const coins = Math.round((afterCopay - deductible) * pct / 100);
  const patient = copay + deductible + coins;
  return { patientCents: patient, insurerCents: charges - patient };
}
export const ESTIMATE_NOTICE = 'Estimate only — not a bill. Final costs depend on the insurer’s decision. Self-pay patients have the right to a Good Faith Estimate under the No Surprises Act and can dispute a bill $400 or more above it.';
export const estimateLine = (cents: number) => formatCents(cents);

/** Typical filing limits; the clinic's own payer contract always wins. */
export function filingLimitDays(payer: string): number {
  if (/medicare/i.test(payer)) return 365;
  if (/medicaid/i.test(payer)) return 180;
  return 90;
}
type ClaimRow = { id: string; status: string; payer_name: string; service_date: string };
/** Unsent claims (draft, ready or denied) within 30 days of — or past — the typical filing limit. */
export function filingAlerts(claims: ClaimRow[], now: Date) {
  return claims
    .filter((c) => ['draft', 'ready', 'practice_denied'].includes(c.status) && !/^self[\s-]?pay$/i.test(c.payer_name.trim()))
    .map((c) => ({ id: c.id, daysLeft: filingLimitDays(c.payer_name) - daysBetween(c.service_date, now), limit: filingLimitDays(c.payer_name) }))
    .filter((a) => a.daysLeft <= 30)
    .sort((a, b) => a.daysLeft - b.daysLeft);
}
