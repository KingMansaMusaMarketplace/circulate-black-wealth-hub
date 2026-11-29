// Stedi TEST-mode eligibility checks. Only Stedi's published mock members are allowed, chosen by a fixed ID,
// so no typed name, birth date or member number ever leaves 1325. Test keys return made-up (PHI-free) data.
export const STEDI_URL = 'https://healthcare.us.stedi.com/2026-06-01/eligibility-check';
export const TEST_NPI = '1999999984'; // Stedi's documented dummy NPI (passes check-digit validation)

type Person = { firstName: string; lastName: string; memberId: string; dateOfBirth: string };
export const STEDI_SCENARIOS: Record<string, { payer: string; payerId: string; person: Person }> = {
  'aetna-active': { payer: 'Aetna', payerId: '60054', person: { firstName: 'Jane', lastName: 'Doe', memberId: 'AETNA12345', dateOfBirth: '2004-04-04' } },
  'ambetter-active': { payer: 'Ambetter', payerId: '68069', person: { firstName: 'John', lastName: 'Doe', memberId: 'AMBETTER123', dateOfBirth: '1994-04-04' } },
  'cigna-active': { payer: 'Cigna', payerId: '62308', person: { firstName: 'James', lastName: 'Jones', memberId: '23456789100', dateOfBirth: '1991-02-02' } },
  'humana-active': { payer: 'Humana', payerId: '61101', person: { firstName: 'Jane', lastName: 'Doe', memberId: 'HUMANA123', dateOfBirth: '1975-05-05' } },
  'kaiser-active': { payer: 'Kaiser Permanente', payerId: 'KSRCN', person: { firstName: 'Jane', lastName: 'Doe', memberId: 'KAISER123456', dateOfBirth: '2002-02-02' } },
  'medicare-active': { payer: 'Medicare (CMS)', payerId: 'CMS', person: { firstName: 'Jane', lastName: 'Doe', memberId: '1AA2CC3DD45', dateOfBirth: '1955-05-05' } },
  'uhc-active': { payer: 'UnitedHealthcare', payerId: '87726', person: { firstName: 'Jane', lastName: 'Doe', memberId: 'UHC123456', dateOfBirth: '1971-01-01' } },
  'uhc-inactive': { payer: 'UnitedHealthcare (ended plan)', payerId: '87726', person: { firstName: 'Jane', lastName: 'Doe', memberId: 'UHCINACTIVE', dateOfBirth: '1971-01-01' } },
};

export function parseStediRequest(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null;
  const id = (body as Record<string, unknown>).scenario;
  return typeof id === 'string' && Object.hasOwn(STEDI_SCENARIOS, id) ? id : null;
}

export function buildStediBody(id: string) {
  const s = STEDI_SCENARIOS[id];
  return {
    payerId: s.payerId,
    provider: { name: { organization: '1325 Clinical Test Clinic' }, npi: TEST_NPI },
    subscriber: { name: { person: { firstName: s.person.firstName, lastName: s.person.lastName } }, memberId: s.person.memberId, dateOfBirth: s.person.dateOfBirth },
    encounter: { services: [{ value: '30', system: 'STC' }] },
  };
}

const money = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && String(v ?? '').trim() !== '' ? n : null; };
// deno-lint-ignore no-explicit-any
type Benefit = Record<string, any>;
const inNetwork = (b: Benefit) => b.inPlanNetworkIndicatorCode !== 'N';
const individual = (b: Benefit) => !b.coverageLevelCode || b.coverageLevelCode === 'IND';

/** Turns a Stedi eligibility answer into the few facts a front desk needs. Never returns names or member numbers. */
// deno-lint-ignore no-explicit-any
export function summarizeEligibility(r: any) {
  if (Array.isArray(r?.plans)) return summarizePlans(r);
  const benefits: Benefit[] = Array.isArray(r?.benefitsInformation) ? r.benefitsInformation : [];
  const plans: Benefit[] = Array.isArray(r?.planStatus) ? r.planStatus : [];
  const codes = new Set([...plans.map((p) => p.statusCode), ...benefits.map((b) => b.code)]);
  const active = codes.has('1') ? true : codes.has('6') ? false : null;
  const pick = (code: string, q?: string) => benefits.find((b) => b.code === code && inNetwork(b) && individual(b) && (!q || b.timeQualifierCode === q) && money(b.benefitAmount ?? b.benefitPercent) !== null);
  const copay = pick('B');
  const coins = pick('A');
  const deductible = pick('C', '23') ?? pick('C');
  const deductibleLeft = pick('C', '29');
  const oop = pick('G', '23') ?? pick('G');
  const planName = plans.find((p) => p.planDetails)?.planDetails ?? benefits.find((b) => b.planCoverage)?.planCoverage ?? null;
  const errors = (Array.isArray(r?.errors) ? r.errors : []).map((e: Benefit) => String(e.description ?? e.code ?? 'error')).slice(0, 3);
  return {
    active, planName: planName ? String(planName).slice(0, 120) : null,
    copay: copay ? money(copay.benefitAmount) : null,
    coinsurancePercent: coins ? Math.round(Number(coins.benefitPercent) * 100) : null,
    deductible: deductible ? money(deductible.benefitAmount) : null,
    deductibleLeft: deductibleLeft ? money(deductibleLeft.benefitAmount) : null,
    outOfPocketMax: oop ? money(oop.benefitAmount) : null,
    errors,
  };
}

// Stedi's 2026-06-01 answer groups benefits under plans[].benefits by kind.
// deno-lint-ignore no-explicit-any
function summarizePlans(r: any) {
  const b: Benefit = r.plans[0]?.benefits ?? {};
  const list = (k: string): Benefit[] => (Array.isArray(b[k]) ? b[k] : []);
  const inNet = (x: Benefit) => x.network?.indicator !== 'OUT_OF_NETWORK';
  const ind = (x: Benefit) => !x.coverageLevel || ['INDIVIDUAL', 'EMPLOYEE_ONLY'].includes(x.coverageLevel);
  const find = (k: string, field: string, period?: string) => {
    const ok = list(k).filter((x) => inNet(x) && ind(x) && money(x[field]) !== null && (!period || x.timePeriod === period));
    return ok.find((x) => x.service?.value === '98') ?? ok.find((x) => x.service?.value === '30') ?? ok[0];
  };
  const statuses = list('statuses');
  const active = statuses.some((x) => x.status === 'ACTIVE_COVERAGE') ? true : statuses.some((x) => /INACTIVE/.test(String(x.status))) ? false : null;
  const planName = statuses.find((x) => x.planCoverageDescription)?.planCoverageDescription ?? null;
  const copay = find('coPayment', 'amount'), coins = find('coInsurance', 'percent');
  const ded = find('deductible', 'amount', 'CONTRACT') ?? find('deductible', 'amount');
  const dedLeft = find('deductible', 'amount', 'REMAINING');
  const oop = find('outOfPocket', 'amount', 'CONTRACT') ?? find('outOfPocket', 'amount');
  const errors = (Array.isArray(r?.errors) ? r.errors : []).map((e: Benefit) => String(e.description ?? e.code ?? 'error')).slice(0, 3);
  return {
    active, planName: planName ? String(planName).slice(0, 120) : null,
    copay: copay ? money(copay.amount) : null,
    coinsurancePercent: coins ? Math.round(Number(coins.percent) * 100) : null,
    deductible: ded ? money(ded.amount) : null,
    deductibleLeft: dedLeft ? money(dedLeft.amount) : null,
    outOfPocketMax: oop ? money(oop.amount) : null,
    errors,
  };
}
