import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, render, fireEvent, screen, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useBusinessInvitations } from '@/hooks/use-business-invitations';
import { InviteBusinessModal } from '@/components/directory/InviteBusinessModal';

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(), single: vi.fn(), not: vi.fn(), success: vi.fn(), error: vi.fn(),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'member', email: 'member@example.com' } }) }));
vi.mock('sonner', () => ({ toast: { success: mocks.success, error: mocks.error } }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  from: () => ({
    insert: () => ({ select: () => ({ single: mocks.single }) }),
    select: () => ({ eq: () => ({ not: mocks.not }) }),
  }),
  functions: { invoke: mocks.invoke },
} }));

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return renderHook(() => useBusinessInvitations(), { wrapper });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.single.mockResolvedValue({ data: { id: 'invite', invitee_email: 'business@example.com' }, error: null });
  mocks.not.mockReturnValue({ order: () => Promise.resolve({ data: [], error: null }) });
});

describe('business invitation email results', () => {
  it.each([
    [400, 'That email address is not valid'],
    [403, 'Confirm your own email before inviting others'],
    [409, 'This business has already been invited'],
    [429, "You have reached today's limit of 10 invitations"],
  ])('does not report success for HTTP %s', async (status, reason) => {
    mocks.invoke.mockResolvedValue({ data: null, error: { context: new Response(JSON.stringify({ error: reason }), { status }) } });
    const { result } = setup();
    const onSuccess = vi.fn();
    act(() => result.current.sendInvitation({ email: 'business@example.com' }, { onSuccess }));
    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith('Invitation not sent', { description: reason }));
    expect(mocks.success).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(mocks.not).toHaveBeenCalledWith('email_sent_at', 'is', null);
  });

  it('reports success only after provider acceptance', async () => {
    mocks.invoke.mockResolvedValue({ data: { success: true, emailResponse: { data: { id: 'provider-id' } } }, error: null });
    const { result } = setup();
    act(() => result.current.sendInvitation({ email: 'business@example.com' }));
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('Invitation sent!', expect.any(Object)));
    expect(mocks.error).not.toHaveBeenCalled();
  });

  it('rejects an unconfirmed provider response', async () => {
    mocks.invoke.mockResolvedValue({ data: { success: true, emailResponse: { error: { message: 'Refused' } } }, error: null });
    const { result } = setup();
    act(() => result.current.sendInvitation({ email: 'business@example.com' }));
    await waitFor(() => expect(mocks.error).toHaveBeenCalled());
    expect(mocks.success).not.toHaveBeenCalled();
  });

  it('keeps the invitation form and entered email open after a refusal', async () => {
    const reason = 'This business has already been invited';
    mocks.invoke.mockResolvedValue({ data: null, error: { context: new Response(JSON.stringify({ error: reason }), { status: 409 }) } });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const onClose = vi.fn();
    render(<QueryClientProvider client={client}><InviteBusinessModal isOpen onClose={onClose} /></QueryClientProvider>);
    fireEvent.change(screen.getByLabelText('Business Email *'), { target: { value: 'business@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send Invitation' }));
    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith('Invitation not sent', { description: reason }));
    expect(screen.getByLabelText('Business Email *')).toHaveValue('business@example.com');
    expect(onClose).not.toHaveBeenCalled();
    expect(mocks.success).not.toHaveBeenCalled();
  });

  it('counts bulk emails rather than successful row inserts', async () => {
    mocks.invoke.mockResolvedValueOnce({ data: { success: true, emailResponse: { data: { id: 'provider-id' } } }, error: null })
      .mockResolvedValueOnce({ data: null, error: new Error('Network failure') });
    const { result } = setup();
    act(() => result.current.sendBulkInvitations([{ email: 'first@example.com' }, { email: 'second@example.com' }]));
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('Sent 1 invitations!', { description: '1 failed to send' }));
    expect(mocks.invoke).toHaveBeenCalledTimes(2);
  });

  it('never shows a success toast when all bulk emails are refused', async () => {
    mocks.invoke.mockResolvedValue({ data: null, error: new Error('Network failure') });
    const { result } = setup();
    act(() => result.current.sendBulkInvitations([{ email: 'first@example.com' }]));
    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith('No invitations sent', { description: '1 failed to send' }));
    expect(mocks.success).not.toHaveBeenCalled();
  });
});