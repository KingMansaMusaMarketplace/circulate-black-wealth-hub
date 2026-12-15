import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const now = Date.now(); const ago = (d: number) => new Date(now - d * 86_400_000).toISOString();
const limits = { sys_high: 160, sys_low: 90, dia_high: 100, dia_low: 50, pulse_high: 120, pulse_low: 45, glucose_high: 250, glucose_low: 70, spo2_low: 90, weight_gain_lb: 3 };
const tables: Record<string, unknown[]> = {
  hc_pilot_rpm_enrollments: [{ id: 'e1', clinic_id: 'c1', patient_id: 'p1', program: 'hypertension', devices: ['blood_pressure'], consent_on: '2026-11-20', education_on: null, status: 'active', is_sample: true, created_at: ago(20), ...limits }],
  hc_pilot_rpm_readings: [
    { id: 'r2', enrollment_id: 'e1', patient_id: 'p1', kind: 'blood_pressure', value: 172, value2: 98, pulse: 70, taken_at: ago(0.1) },
    { id: 'r1', enrollment_id: 'e1', patient_id: 'p1', kind: 'blood_pressure', value: 130, value2: 82, pulse: 68, taken_at: ago(1) },
  ],
  hc_pilot_rpm_alerts: [{ id: 'a1', enrollment_id: 'e1', patient_id: 'p1', reading_id: 'r2', kind: 'out_of_range', detail: 'Top blood pressure number 172 is above the limit of 160', status: 'open', created_at: ago(0.1) }],
  hc_pilot_rpm_time_logs: [{ id: 't1', enrollment_id: 'e1', patient_id: 'p1', minutes: 25, performed_on: new Date(now).toISOString().slice(0, 10) }],
  hc_members: [],
};
const requested: (string | null)[] = [];
const rpc = vi.fn(async (fn: string, _args?: unknown) => fn === 'hc_pilot_rpm_summary'
  ? { data: [{ enrollment_id: 'e1', patient_id: 'p1', status: 'active', program: 'hypertension', education_on: null, reading_days: 18, staff_minutes: 25, open_alerts: 1 }], error: null }
  : { data: 0, error: null });
vi.mock('@/pages/health/workspace/hc', () => ({
  db: { rpc: (fn: string, args: unknown) => rpc(fn, args) },
  useRows: (table: string, clinicId: string | null) => { requested.push(clinicId ? table : null); return { rows: clinicId ? tables[table] ?? [] : [], loading: false, error: '', reload: async () => null }; },
}));

import PilotMedicalAngels from '@/pages/health/workspace/PilotMedicalAngels';
const patients = [{ id: 'p1', first_name: 'Avery', last_name: 'Sample', is_real: false }];

describe('MedicalAngels.ai screens', () => {
  beforeEach(() => { requested.length = 0; rpc.mockClear(); });

  it('shows the monitoring dashboard, the waiting alert and the tracker to a doctor', async () => {
    render(<PilotMedicalAngels clinicId="c1" patients={patients} role="doctor" userId="u1" />);
    expect(screen.getByText(/sample data only/i)).toBeInTheDocument();
    expect(screen.getByText('172/98 mmHg')).toBeInTheDocument();
    expect(screen.getByText('1 alert waiting')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Enroll a test patient' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Alerts (1)' }));
    expect(screen.getByText('Top blood pressure number 172 is above the limit of 160')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Billing tracker' }));
    await waitFor(() => expect(screen.getByText('Both thresholds met')).toBeInTheDocument());
    expect(screen.getByText(/does not choose billing codes/i)).toBeInTheDocument();
  });

  it('keeps enrollment and limits away from nurses', () => {
    render(<PilotMedicalAngels clinicId="c1" patients={patients} role="nurse" userId="u2" />);
    expect(screen.queryByRole('tab', { name: 'Enroll a test patient' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Alert limits' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Add a reading' })).toBeInTheDocument();
  });

  it('gives billers the counts only and never requests readings', async () => {
    render(<PilotMedicalAngels clinicId="c1" patients={patients} role="biller" userId="u3" />);
    expect(screen.queryByRole('tab', { name: 'Monitoring dashboard' })).toBeNull();
    await waitFor(() => expect(screen.getByText('Both thresholds met')).toBeInTheDocument());
    expect(requested.every((t) => t === null)).toBe(true);
    expect(rpc.mock.calls.some(([fn]) => fn === 'hc_pilot_rpm_flag_missed')).toBe(false);
    expect(screen.queryByText('172/98 mmHg')).toBeNull();
  });

  it('shows nothing to the front desk', () => {
    render(<PilotMedicalAngels clinicId="c1" patients={patients} role="front_desk" userId="u4" />);
    expect(screen.getByText(/open to the clinic’s doctors, nurses and billing staff/i)).toBeInTheDocument();
  });
});
