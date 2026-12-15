import { describe, expect, it } from 'vitest';
import {
  STARTER_LIMITS, monitoringPermissions, monitoringReadiness, nextAlertSteps, readingFlags, trackerPeriods,
  validateAlertResponse, validateEnrollment, validateReading, validateTimeLog,
} from '@/lib/clinical/medical-angels';

const today = '2026-12-14';

describe('MedicalAngels.ai enrollment', () => {
  const base = { patient_id: 'p1', program: 'hypertension', devices: ['blood_pressure'], consent_on: '2026-12-01', limits: STARTER_LIMITS, limitsConfirmed: true, today };
  it('needs a consent date, a device and the doctor to confirm the alert limits', () => {
    expect(validateEnrollment(base)).toBeNull();
    expect(validateEnrollment({ ...base, limitsConfirmed: false })).not.toBeNull();
    expect(validateEnrollment({ ...base, consent_on: '' })).not.toBeNull();
    expect(validateEnrollment({ ...base, devices: [] })).not.toBeNull();
    expect(validateEnrollment({ ...base, limits: { ...STARTER_LIMITS, sys_low: 170 } })).not.toBeNull();
  });
});

describe('home readings', () => {
  it('accepts only enrolled devices and believable numbers', () => {
    expect(validateReading({ kind: 'blood_pressure', value: 130, value2: 82 }, ['blood_pressure'])).toBeNull();
    expect(validateReading({ kind: 'blood_pressure', value: 80, value2: 90 }, ['blood_pressure'])).not.toBeNull();
    expect(validateReading({ kind: 'glucose', value: 110 }, ['blood_pressure'])).not.toBeNull();
    expect(validateReading({ kind: 'weight', value: 180, note: '123-45-6789' }, ['weight'])).not.toBeNull();
  });
  it('flags readings outside the doctor’s limits and stays quiet inside them', () => {
    expect(readingFlags({ kind: 'blood_pressure', value: 172, value2: 98 }, STARTER_LIMITS)).toEqual(['Top blood pressure number 172 is above the limit of 160']);
    expect(readingFlags({ kind: 'blood_pressure', value: 160, value2: 100 }, STARTER_LIMITS)).toEqual([]);
    expect(readingFlags({ kind: 'glucose', value: 62 }, STARTER_LIMITS)).toHaveLength(1);
    expect(readingFlags({ kind: 'weight', value: 188.6 }, STARTER_LIMITS, 184.4)).toHaveLength(1);
    expect(readingFlags({ kind: 'weight', value: 186 }, STARTER_LIMITS, 184.4)).toEqual([]);
    expect(readingFlags({ kind: 'weight', value: 300 }, STARTER_LIMITS, null)).toEqual([]);
  });
});

describe('alerts', () => {
  it('only step forward and need a written response to resolve', () => {
    expect(nextAlertSteps('open')).toEqual(['acknowledged', 'resolved']);
    expect(nextAlertSteps('acknowledged')).toEqual(['resolved']);
    expect(nextAlertSteps('resolved')).toEqual([]);
    expect(validateAlertResponse('ok')).not.toBeNull();
    expect(validateAlertResponse('Called patient; recheck tomorrow')).toBeNull();
  });
});

describe('staff time', () => {
  it('counts only personal, attested minutes', () => {
    const t = { minutes: 12, activity: 'patient_call', performed_on: today, attested: true, today };
    expect(validateTimeLog(t)).toBeNull();
    expect(validateTimeLog({ ...t, attested: false })).not.toBeNull();
    expect(validateTimeLog({ ...t, minutes: 0 })).not.toBeNull();
    expect(validateTimeLog({ ...t, minutes: 121 })).not.toBeNull();
    expect(validateTimeLog({ ...t, performed_on: '2026-12-15' })).not.toBeNull();
  });
});

describe('billing tracker', () => {
  it('uses 16 days of readings and 20 staff minutes as the thresholds', () => {
    expect(monitoringReadiness(15, 19)).toMatchObject({ daysMet: false, daysToGo: 1, firstMinutesMet: false, extraBlocks: 0, minutesToNext: 1 });
    expect(monitoringReadiness(16, 20)).toMatchObject({ daysMet: true, daysToGo: 0, firstMinutesMet: true, extraBlocks: 0, minutesToNext: 20 });
    expect(monitoringReadiness(18, 45)).toMatchObject({ daysMet: true, firstMinutesMet: true, extraBlocks: 1, minutesToNext: 15 });
  });
  it('offers the last 30 days and two calendar months', () => {
    const p = trackerPeriods(new Date(2026, 11, 14, 12));
    expect(p[0]).toMatchObject({ from: '2026-11-15', to: '2026-12-14' });
    expect(p[1]).toMatchObject({ from: '2026-12-01', to: '2026-12-31' });
    expect(p[2]).toMatchObject({ from: '2026-11-01', to: '2026-11-30' });
  });
});

describe('roles', () => {
  it('lets only owners and doctors set limits and keeps billers to counts', () => {
    expect(monitoringPermissions('doctor').enrollAndSetLimits).toBe(true);
    expect(monitoringPermissions('nurse')).toMatchObject({ enrollAndSetLimits: false, addReadings: true, respondToAlerts: true });
    expect(monitoringPermissions('biller')).toMatchObject({ viewReadings: false, viewTracker: true, logTime: false });
    expect(monitoringPermissions('front_desk')).toMatchObject({ viewReadings: false, viewTracker: false });
  });
});
