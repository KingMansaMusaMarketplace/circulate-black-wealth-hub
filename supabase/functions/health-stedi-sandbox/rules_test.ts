import { assertEquals } from 'jsr:@std/assert@1';
import { buildStediBody, parseStediRequest, summarizeEligibility } from './rules.ts';

Deno.test('only fixed Stedi mock scenarios are accepted', () => {
  assertEquals(parseStediRequest({ scenario: 'aetna-active' }), 'aetna-active');
  assertEquals(parseStediRequest({ scenario: 'toString' }), null);
  assertEquals(parseStediRequest({ scenario: 'aetna-active', memberId: 'X' }), 'aetna-active');
  assertEquals(parseStediRequest({ firstName: 'Real' }), null);
  assertEquals(buildStediBody('uhc-inactive').subscriber.memberId, 'UHCINACTIVE');
});

Deno.test('summary reads active status, copay and deductibles without names', () => {
  const s = summarizeEligibility({
    subscriber: { firstName: 'Jane', memberId: 'X' },
    planStatus: [{ statusCode: '1', planDetails: 'Gold PPO' }],
    benefitsInformation: [
      { code: 'B', benefitAmount: '25', inPlanNetworkIndicatorCode: 'Y' },
      { code: 'B', benefitAmount: '60', inPlanNetworkIndicatorCode: 'N' },
      { code: 'C', coverageLevelCode: 'IND', timeQualifierCode: '23', benefitAmount: '1500' },
      { code: 'C', coverageLevelCode: 'IND', timeQualifierCode: '29', benefitAmount: '400' },
      { code: 'A', benefitPercent: '0.2' },
    ],
  });
  assertEquals(s, { active: true, planName: 'Gold PPO', copay: 25, coinsurancePercent: 20, deductible: 1500, deductibleLeft: 400, outOfPocketMax: null, errors: [] });
  assertEquals(summarizeEligibility({ planStatus: [{ statusCode: '6' }] }).active, false);
});

Deno.test('reads the newer plans layout from Stedi', () => {
  const s = summarizeEligibility({ plans: [{ benefits: {
    statuses: [{ status: 'ACTIVE_COVERAGE', planCoverageDescription: 'Gold Plan' }],
    coPayment: [{ coverageLevel: 'EMPLOYEE_ONLY', network: { indicator: 'IN_NETWORK' }, service: { value: '33' }, amount: '25' }, { coverageLevel: 'EMPLOYEE_ONLY', network: { indicator: 'IN_NETWORK' }, service: { value: '98' }, amount: '30' }],
    deductible: [{ coverageLevel: 'INDIVIDUAL', network: { indicator: 'IN_NETWORK' }, timePeriod: 'CONTRACT', amount: '500' }, { coverageLevel: 'INDIVIDUAL', network: { indicator: 'IN_NETWORK' }, timePeriod: 'REMAINING', amount: '400' }],
  } }] });
  assertEquals([s.active, s.planName, s.copay, s.deductible, s.deductibleLeft], [true, 'Gold Plan', 30, 500, 400]);
});
