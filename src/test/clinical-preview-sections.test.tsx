import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HelmetProvider } from 'react-helmet-async';
import { MemoryRouter } from 'react-router-dom';
import { DEMO_APPOINTMENTS, DEMO_CASES, DEMO_PATIENTS } from '../../supabase/functions/health-access/demo-data';

const mocks = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    functions: { invoke: mocks.invoke },
    auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }), onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })) },
  },
}));

import HealthDemoPage from '@/pages/health/HealthDemoPage';

afterEach(cleanup);
const open = (name: string) => fireEvent.click(screen.getAllByRole('button', { name })[0]);
const show = () => render(<HelmetProvider><MemoryRouter><HealthDemoPage /></MemoryRouter></HelmetProvider>);

describe('preview sections use case details sent after approval', () => {
  it('shows each section from the server answer', async () => {
    mocks.invoke.mockResolvedValue({ data: { ok: true, patients: DEMO_PATIENTS, appointments: DEMO_APPOINTMENTS, cases: DEMO_CASES }, error: null });
    show();
    await screen.findByText("Kayla's morning brief", {}, { timeout: 20000 });
    expect(screen.getByText(/weight is down 6 lb/)).toBeTruthy();
    open('Inbox & Tasks'); expect(screen.getAllByText(/Potassium 5.6/).length).toBeGreaterThan(0);
    open('Lab Orders & Results'); expect(screen.getAllByText(/Basic Metabolic Panel/).length).toBeGreaterThan(0);
    open('e-Prescriptions'); expect(screen.getAllByText('Levothyroxine').length).toBeGreaterThan(0);
    open('Video Visits'); expect(screen.getByText(/Thyroid lab review/)).toBeTruthy();
    open('CME Record Review'); expect(screen.getByText('Case: Jordan Sample v. Sample Insurance Co.')).toBeTruthy();
    open('Chronic Care Plans'); expect(screen.getAllByText(/CPT 99490/).length).toBeGreaterThan(0);
    open('Kayla Voice Outreach'); expect(screen.getByText(/after-hospital check-in$/)).toBeTruthy();
    open('Referrals'); expect(screen.getAllByText(/Sample Heart Center/).length).toBeGreaterThan(0);
    open('Activity Log'); expect(screen.getAllByText(/Unusual access/).length).toBeGreaterThan(0);
  }, 30000);

  it('stays locked when the server sends no case details', async () => {
    mocks.invoke.mockResolvedValue({ data: { ok: true, patients: DEMO_PATIENTS, appointments: DEMO_APPOINTMENTS }, error: null });
    show();
    expect(await screen.findByText(/could not be loaded/)).toBeTruthy();
  });
});
