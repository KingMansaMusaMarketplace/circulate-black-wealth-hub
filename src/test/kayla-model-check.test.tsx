import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ModelCheck from '@/components/admin/ModelCheck';

const { invoke, success, error } = vi.hoisted(() => ({ invoke: vi.fn(), success: vi.fn(), error: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke } } }));
vi.mock('sonner', () => ({ toast: { success, error } }));

const overview = (ready: boolean | null) => ({ catalogRead: true, names: {}, trials: [], seats: {
  quick: { label: 'Everyday answers', model: 'google/current', previous: null, standing: null, baselineReady: ready,
    candidates: [{ id: 'google/newer', name: 'Newer model', costRatio: 1, releasedOn: null, namedReplacement: false }] },
  deep: { label: 'Deeper answers', model: 'google/deeper', previous: null, standing: null, baselineReady: true, candidates: [] },
} });
function open() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<MemoryRouter><QueryClientProvider client={client}><ModelCheck /></QueryClientProvider></MemoryRouter>);
}
beforeEach(() => vi.resetAllMocks());
describe('model comparison prerequisites', () => {
  it.each([false, null])('does not offer an unready comparison (%s)', async (ready) => {
    invoke.mockResolvedValue({ data: overview(ready), error: null });
    open();
    expect(await screen.findByRole('button', { name: 'Test it' })).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Open Kayla scoreboard' })).toHaveAttribute('href', '/admin/kayla-scoreboard');
    expect(invoke).toHaveBeenCalledTimes(1);
  });
  it('handles newly missing baseline as guidance without claiming a test started', async () => {
    invoke.mockImplementation(async (_name, { body }) => body.action === 'overview'
      ? { data: overview(true), error: null }
      : { data: { ok: false, code: 'baseline_required', message: 'Run the full test first. Nothing was changed.' }, error: null });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Test it' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Run the full test first.');
    expect(success).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Open Kayla scoreboard' })).toBeVisible();
  });
  it('confirms a started test only after the server accepts it', async () => {
    invoke.mockImplementation(async (_name, { body }) => ({ data: body.action === 'overview' ? overview(true) : { ok: true }, error: null }));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Test it' }));
    await waitFor(() => expect(success).toHaveBeenCalledTimes(1));
    expect(invoke).toHaveBeenCalledWith('kayla-model-check', { body: { action: 'start', seat: 'quick', candidate: 'google/newer' } });
  });
});