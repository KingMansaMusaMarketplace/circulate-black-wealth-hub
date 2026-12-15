// MedicalAngels.ai home monitoring for the 1325 Clinical pilot (made-up test patients only).
// Mirrors the database rules in hc_pilot_rpm_enrollments_validate, hc_pilot_rpm_readings_validate,
// hc_pilot_rpm_readings_alert, hc_pilot_rpm_alerts_validate and hc_pilot_rpm_time_logs_validate.
// The database is the real lock; these functions only shape the screen. No device is connected,
// nothing is sent to a patient or an insurer, and the billing tracker is a readiness checklist only.

const SSN = /\d{3}-\d{2}-\d{4}/;
const textOk = (t?: string | null) => !t || (t.length <= 200 && !SSN.test(t));

export const RPM_PROGRAMS = { hypertension: 'High blood pressure', diabetes: 'Diabetes', heart_failure: 'Heart failure', copd: 'Chronic lung disease (COPD)' } as const;
export type RpmProgram = keyof typeof RPM_PROGRAMS;

export const RPM_DEVICES = { blood_pressure: 'Blood pressure cuff', weight: 'Scale', glucose: 'Blood sugar meter', pulse_ox: 'Oxygen (finger) sensor' } as const;
export type RpmDevice = keyof typeof RPM_DEVICES;
export const RPM_DEVICE_UNITS: Record<RpmDevice, string> = { blood_pressure: 'mmHg', weight: 'lb', glucose: 'mg/dL', pulse_ox: '%' };

export const RPM_ACTIVITIES = { data_review: 'Reviewed readings', patient_call: 'Spoke with the patient', care_plan: 'Updated the care plan', device_help: 'Helped with the device' } as const;
export type RpmActivity = keyof typeof RPM_ACTIVITIES;

export type RpmLimits = {
  sys_high: number; sys_low: number; dia_high: number; dia_low: number; pulse_high: number; pulse_low: number;
  glucose_high: number; glucose_low: number; spo2_low: number; weight_gain_lb: number;
};
/** Starting points shown in the enrollment form. The doctor reviews and sets the limits for each patient. */
export const STARTER_LIMITS: RpmLimits = { sys_high: 160, sys_low: 90, dia_high: 100, dia_low: 50, pulse_high: 120, pulse_low: 45, glucose_high: 250, glucose_low: 70, spo2_low: 90, weight_gain_lb: 3 };

const between = (v: number, lo: number, hi: number) => Number.isFinite(v) && v >= lo && v <= hi;
export function validateLimits(l: RpmLimits): string | null {
  const ok = between(l.sys_high, 100, 250) && between(l.sys_low, 60, 120) && l.sys_low < l.sys_high
    && between(l.dia_high, 60, 150) && between(l.dia_low, 30, 90) && l.dia_low < l.dia_high
    && between(l.pulse_high, 80, 200) && between(l.pulse_low, 30, 70)
    && between(l.glucose_high, 140, 500) && between(l.glucose_low, 40, 100)
    && between(l.spo2_low, 80, 96) && between(l.weight_gain_lb, 1, 10);
  return ok ? null : 'One of the alert limits is outside the range this screen accepts.';
}

export function validateEnrollment(e: { patient_id: string; program: string; devices: string[]; consent_on: string; limits: RpmLimits; limitsConfirmed: boolean; today: string }): string | null {
  if (!e.patient_id) return 'Choose a test patient.';
  if (!(e.program in RPM_PROGRAMS)) return 'Choose a monitoring program.';
  if (!e.devices.length || e.devices.some((d) => !(d in RPM_DEVICES))) return 'Choose at least one home device.';
  if (!e.consent_on || e.consent_on > e.today) return 'Record the date the practice consent was given.';
  const l = validateLimits(e.limits); if (l) return l;
  if (!e.limitsConfirmed) return 'The doctor must confirm the alert limits for this patient.';
  return null;
}

export type RpmReadingInput = { kind: string; value: number; value2?: number | null; pulse?: number | null; note?: string | null };
export function validateReading(r: RpmReadingInput, devices: string[]): string | null {
  if (!devices.includes(r.kind)) return 'This patient is not enrolled with that device.';
  if (r.kind === 'blood_pressure') {
    if (!between(r.value, 50, 300) || r.value2 == null || !between(r.value2, 20, 200) || r.value2 >= r.value) return 'Enter a believable blood pressure (top number above bottom number).';
  } else if (r.kind === 'weight') { if (!between(r.value, 50, 700)) return 'Weight must be between 50 and 700 lb.'; }
  else if (r.kind === 'glucose') { if (!between(r.value, 20, 700)) return 'Blood sugar must be between 20 and 700.'; }
  else if (r.kind === 'pulse_ox') { if (!between(r.value, 50, 100)) return 'Oxygen level must be between 50 and 100.'; }
  else return 'Choose a device.';
  if (r.pulse != null && !between(r.pulse, 20, 250)) return 'Pulse must be between 20 and 250.';
  if (!textOk(r.note)) return 'Notes must be 200 characters or less with no Social Security numbers.';
  return null;
}

/** What the database will flag for this reading. `previousWeight` is the weight reading just before it. */
export function readingFlags(r: RpmReadingInput, l: RpmLimits, previousWeight?: number | null): string[] {
  const out: string[] = [];
  if (r.kind === 'blood_pressure') {
    if (r.value > l.sys_high) out.push(`Top blood pressure number ${Math.round(r.value)} is above the limit of ${l.sys_high}`);
    if (r.value < l.sys_low) out.push(`Top blood pressure number ${Math.round(r.value)} is below the limit of ${l.sys_low}`);
    if (r.value2 != null && r.value2 > l.dia_high) out.push(`Bottom blood pressure number ${Math.round(r.value2)} is above the limit of ${l.dia_high}`);
    if (r.value2 != null && r.value2 < l.dia_low) out.push(`Bottom blood pressure number ${Math.round(r.value2)} is below the limit of ${l.dia_low}`);
  } else if (r.kind === 'glucose') {
    if (r.value > l.glucose_high) out.push(`Blood sugar ${Math.round(r.value)} is above the limit of ${l.glucose_high}`);
    if (r.value < l.glucose_low) out.push(`Blood sugar ${Math.round(r.value)} is below the limit of ${l.glucose_low}`);
  } else if (r.kind === 'pulse_ox') {
    if (r.value < l.spo2_low) out.push(`Oxygen level ${Math.round(r.value)}% is below the limit of ${l.spo2_low}%`);
  } else if (r.kind === 'weight' && previousWeight != null && r.value - previousWeight >= l.weight_gain_lb) {
    out.push(`Weight is up ${(r.value - previousWeight).toFixed(1)} lb since the previous reading (limit ${l.weight_gain_lb} lb)`);
  }
  if (r.pulse != null) {
    if (r.pulse > l.pulse_high) out.push(`Pulse ${r.pulse} is above the limit of ${l.pulse_high}`);
    if (r.pulse < l.pulse_low) out.push(`Pulse ${r.pulse} is below the limit of ${l.pulse_low}`);
  }
  return out;
}

export const formatReading = (r: { kind: string; value: number | string; value2?: number | string | null }) =>
  r.kind === 'blood_pressure' ? `${Math.round(Number(r.value))}/${Math.round(Number(r.value2))} mmHg`
    : r.kind === 'weight' ? `${Number(r.value).toFixed(1)} lb`
      : r.kind === 'glucose' ? `${Math.round(Number(r.value))} mg/dL` : `${Math.round(Number(r.value))}%`;

/** Readings stop counting as current after this many days; the database writes one alert per quiet stretch. */
export const MISSED_READING_DAYS = 3;
export function daysSince(iso: string | null | undefined, now: Date): number | null {
  if (!iso) return null;
  return Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 86_400_000));
}

export const ALERT_STATUS_LABELS = { open: 'Needs a response', acknowledged: 'Seen — in progress', resolved: 'Resolved' } as const;
export type AlertStatus = keyof typeof ALERT_STATUS_LABELS;
export function nextAlertSteps(s: string): AlertStatus[] {
  if (s === 'open') return ['acknowledged', 'resolved'];
  if (s === 'acknowledged') return ['resolved'];
  return [];
}
export function validateAlertResponse(note: string): string | null {
  const n = note.trim();
  if (n.length < 5 || !textOk(n)) return 'Write what was done (5 to 200 characters, no Social Security numbers).';
  return null;
}

export function validateTimeLog(t: { minutes: number; activity: string; performed_on: string; attested: boolean; note?: string | null; today: string }): string | null {
  if (!Number.isInteger(t.minutes) || t.minutes < 1 || t.minutes > 120) return 'Minutes must be a whole number between 1 and 120.';
  if (!(t.activity in RPM_ACTIVITIES)) return 'Choose what the time was spent on.';
  if (!t.performed_on || t.performed_on > t.today) return 'The date cannot be in the future.';
  if (!t.attested) return 'Confirm that you personally spent this time.';
  if (!textOk(t.note)) return 'Notes must be 200 characters or less with no Social Security numbers.';
  return null;
}
export const TIME_ATTESTATION = 'I personally spent this time on this patient’s monitoring. Automated activity by the system is not counted.';

// ---- Billing tracker: a readiness checklist, never a claim, a code suggestion or a payment promise. ----
/** Commonly used thresholds for remote monitoring. The clinic's biller confirms current payer rules. */
export const READING_DAYS_THRESHOLD = 16;
export const STAFF_MINUTES_THRESHOLD = 20;
export const BILLING_TRACKER_NOTICE = 'Readiness checklist only. It counts days with readings and staff minutes for made-up test patients. It does not choose billing codes, show money as earned, submit anything or promise payment — your biller confirms current Medicare and insurer rules.';

export type MonitoringReadiness = {
  readingDays: number; daysMet: boolean; daysToGo: number;
  staffMinutes: number; firstMinutesMet: boolean; extraBlocks: number; minutesToNext: number;
};
export function monitoringReadiness(readingDays: number, staffMinutes: number): MonitoringReadiness {
  const days = Math.max(0, Math.floor(readingDays)); const mins = Math.max(0, Math.floor(staffMinutes));
  const blocks = Math.floor(mins / STAFF_MINUTES_THRESHOLD);
  return {
    readingDays: days, daysMet: days >= READING_DAYS_THRESHOLD, daysToGo: Math.max(0, READING_DAYS_THRESHOLD - days),
    staffMinutes: mins, firstMinutesMet: blocks >= 1, extraBlocks: Math.max(0, blocks - 1),
    minutesToNext: STAFF_MINUTES_THRESHOLD - (mins % STAFF_MINUTES_THRESHOLD),
  };
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export type TrackerPeriod = { key: string; label: string; from: string; to: string };
/** Last 30 days plus this and the previous calendar month. */
export function trackerPeriods(now: Date): TrackerPeriod[] {
  const start = new Date(now); start.setDate(start.getDate() - 29);
  const month = (offset: number) => {
    const first = new Date(now.getFullYear(), now.getMonth() + offset, 1); const last = new Date(now.getFullYear(), now.getMonth() + offset + 1, 0);
    return { from: iso(first), to: iso(last), label: first.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) };
  };
  return [
    { key: 'last30', label: 'Last 30 days', from: iso(start), to: iso(now) },
    { key: 'this', ...month(0) }, { key: 'prev', ...month(-1) },
  ];
}
export const localDateIso = iso;

/** What each clinic role may do on the MedicalAngels.ai screens (the database enforces the same). */
export function monitoringPermissions(role: string | null | undefined) {
  const r = role ?? '';
  const clinical = r === 'owner' || r === 'doctor' || r === 'nurse';
  const doctor = r === 'owner' || r === 'doctor';
  return { viewReadings: clinical, addReadings: clinical, respondToAlerts: clinical, logTime: clinical, enrollAndSetLimits: doctor, viewTracker: clinical || r === 'biller' };
}
