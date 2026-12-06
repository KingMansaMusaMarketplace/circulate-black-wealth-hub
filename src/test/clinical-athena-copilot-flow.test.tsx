import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import PilotAthenaSandbox from '@/pages/health/workspace/PilotAthenaSandbox';

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), auth: undefined as undefined | (() => void) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  functions: { invoke: mocks.invoke }, auth: { onAuthStateChange: (cb: () => void) => { mocks.auth = cb; return { data: { subscription: { unsubscribe: vi.fn() } } }; } },
} }));
vi.mock('@/pages/health/clinical-request', () => ({ clinicalRequestHeaders: () => ({}) }));
const patient = { resourceType: 'Patient', id: 'a-195900.E-60178', name: [{ given: ['Fictional'], family: 'Doe' }] };
const chart = { patient, resources: [
  { resourceType: 'Observation', id: 'o1', code: { text: 'Creatinine', coding: [{ code: '2160-0' }] }, valueQuantity: { value: 1.2, unit: 'mg/dL' }, effectiveDateTime: '2025-03-02', status: 'final' },
  { resourceType: 'Encounter', id: 'e1', status: 'finished', type: [{ text: 'Office visit' }], period: { start: '2026-01-02' }, location: [{ location: { display: 'Test Clinic' } }] },
  { resourceType: 'DocumentReference', id: 'd1', status: 'current', docStatus: 'final', description: 'Follow-up note', date: '2026-01-02' },
], availability: { allergies: false } };
beforeEach(() => { cleanup(); mocks.invoke.mockReset(); });
describe('sandbox co-pilot selection flow', () => {
  it('reads a selected practice 195900 test patient and clears the session-only result', async () => {
    mocks.invoke.mockResolvedValueOnce({ data: { patients: [patient] }, error: null }).mockResolvedValueOnce({ data: chart, error: null });
    const onChart = vi.fn(), onClear = vi.fn();
    render(<PilotAthenaSandbox onChart={onChart} onClear={onClear} />);
    fireEvent.click(screen.getByRole('button', { name: 'Find test patients' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Open briefing' }));
    await screen.findByRole('region', { name: 'athenahealth pre-visit briefing' });
    expect(mocks.invoke.mock.calls[1][1].body).toEqual({ action: 'chart', patientId: 'a-195900.E-60178' });
    expect(onChart).toHaveBeenCalledTimes(1);
    expect(onChart.mock.calls[0][0].creatinine.value).toBe(1.2);
    expect(screen.getByText('Office visit')).toBeInTheDocument();
    expect(screen.getByText('Where: Test Clinic')).toBeInTheDocument();
    expect(screen.getByText('Follow-up note')).toBeInTheDocument();
    expect(screen.getAllByText('Title only; document content not retrieved.')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Clear sandbox records' }));
    expect(screen.queryByRole('region', { name: 'athenahealth pre-visit briefing' })).toBeNull();
  });
  it('rejects a response belonging to a different patient', async () => {
    mocks.invoke.mockResolvedValueOnce({ data: { patients: [patient] }, error: null }).mockResolvedValueOnce({ data: { ...chart, patient: { ...patient, id: 'a-195900.E-60179' } }, error: null });
    const onChart = vi.fn();
    render(<PilotAthenaSandbox onChart={onChart} onClear={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Find test patients' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Open briefing' }));
    await screen.findByRole('alert');
    expect(onChart).not.toHaveBeenCalled();
    expect(screen.queryByRole('region', { name: 'athenahealth pre-visit briefing' })).toBeNull();
  });
  it('ignores a delayed chart response after the search input changes', async () => {
    let resolve: ((v: unknown) => void) | undefined;
    mocks.invoke.mockResolvedValueOnce({ data: { patients: [patient] }, error: null }).mockImplementationOnce(() => new Promise(r => { resolve = r; }));
    const onChart = vi.fn();
    render(<PilotAthenaSandbox onChart={onChart} onClear={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Find test patients' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Open briefing' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Test patient last name' }), { target: { value: 'Other' } });
    resolve?.({ data: chart, error: null });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Find test patients' })).toBeEnabled());
    expect(onChart).not.toHaveBeenCalled();
  });
});