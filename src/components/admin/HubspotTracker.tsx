import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

interface Status { ready: boolean; connected: boolean }
interface Contact { found: boolean; noEmail?: boolean; stage?: string | null; leadStatus?: string | null; lastContacted?: string | null }

const invoke = async (body: Record<string, unknown>) => {
  const { data, error } = await supabase.functions.invoke('hubspot-tracker', { body });
  if (error) {
    let message = 'HubSpot could not be reached. Please try again.';
    try { const detail = await (error as any).context?.json?.(); if (typeof detail?.error === 'string') message = detail.error; } catch { /* keep default */ }
    throw new Error(message);
  }
  if (typeof data?.error === 'string') throw new Error(data.error);
  return data;
};

const useHubspotStatus = () => useQuery({
  queryKey: ['hubspot-status'],
  queryFn: async () => (await invoke({ action: 'status' })) as Status,
  staleTime: 60_000,
  retry: false,
});

function waitForOAuthCompletion(popup: Window) {
  return new Promise<void>((resolve, reject) => {
    let poll: number | undefined;
    const cleanup = () => {
      window.removeEventListener('message', onMessage);
      if (poll !== undefined) window.clearInterval(poll);
    };
    const onMessage = (event: MessageEvent) => {
      const type = event.data?.type;
      if (
        event.origin !== window.location.origin || event.source !== popup || event.data?.connectorId !== 'hubspot' ||
        (type !== 'appUserConnectorOAuthComplete' && type !== 'appUserConnectorOAuthFailed')
      ) return;
      cleanup();
      if (type === 'appUserConnectorOAuthComplete') { resolve(); return; }
      popup.close();
      reject(new Error(event.data?.reason ?? 'HubSpot was not connected.'));
    };
    window.addEventListener('message', onMessage);
    poll = window.setInterval(() => {
      if (!popup.closed) return;
      cleanup();
      reject(new Error('The HubSpot window was closed before it finished.'));
    }, 500);
  });
}

/** The connect / disconnect strip shown once at the top of Client Drafts. */
export const HubspotConnection: React.FC = () => {
  const queryClient = useQueryClient();
  const { data: status, isLoading, error } = useHubspotStatus();
  const [busy, setBusy] = React.useState(false);
  const [needsReconnect, setNeedsReconnect] = React.useState(false);

  React.useEffect(() => {
    const onReconnect = () => setNeedsReconnect(true);
    window.addEventListener('hubspot-reconnect-required', onReconnect);
    return () => window.removeEventListener('hubspot-reconnect-required', onReconnect);
  }, []);

  const connect = async () => {
    // Open the window during the click so the browser does not block it.
    const popup = window.open('', 'lovable-oauth', 'width=600,height=720');
    if (!popup) { toast.error('Your browser blocked the HubSpot window. Allow pop-ups and try again.'); return; }
    setBusy(true);
    const again = needsReconnect || !!status?.connected;
    try {
      const data = await invoke({ action: 'start', origin: window.location.origin });
      const completion = waitForOAuthCompletion(popup);
      popup.location.href = data.authorizationUrl;
      await completion;
      setNeedsReconnect(false);
      await queryClient.invalidateQueries({ queryKey: ['hubspot-status'] });
      toast.success(again ? 'Reconnected to HubSpot.' : 'Connected to HubSpot.');
    } catch (e) {
      popup.close();
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    try {
      await invoke({ action: 'disconnect' });
      await queryClient.invalidateQueries({ queryKey: ['hubspot-status'] });
      toast.success('Disconnected from HubSpot.');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (isLoading) return null;
  return (
    <div className="flex flex-col gap-2 rounded-md border border-border bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-muted-foreground">
        <span className="font-medium text-foreground">HubSpot customer tracker. </span>
        {error ? 'Its status could not be checked just now.'
          : !status?.ready ? 'Setup is not finished yet, so it cannot be connected.'
          : needsReconnect ? 'Your HubSpot access needs to be renewed.'
          : status.connected ? 'Connected. You can check whether a person is already in your HubSpot. Nothing is added or changed there.'
          : 'Connect your HubSpot login to check whether a person is already in your HubSpot. The app can only look; it cannot add or change anything.'}
      </p>
      {!error && status?.ready && (
        <div className="flex shrink-0 gap-2">
          {(needsReconnect || !status.connected) && (
            <Button size="sm" onClick={connect} disabled={busy}>{needsReconnect ? 'Reconnect HubSpot' : 'Connect HubSpot'}</Button>
          )}
          {status.connected && !needsReconnect && (
            <Button size="sm" variant="outline" onClick={disconnect} disabled={busy}>Disconnect</Button>
          )}
        </div>
      )}
    </div>
  );
};

/** One draft's "is this person in HubSpot?" check. Shown only when HubSpot is connected. */
export const HubspotContactCheck: React.FC<{ draftId: string }> = ({ draftId }) => {
  const { data: status } = useHubspotStatus();
  const [busy, setBusy] = React.useState(false);
  const [contact, setContact] = React.useState<Contact | null>(null);
  if (!status?.ready || !status.connected) return null;

  const check = async () => {
    setBusy(true);
    try {
      const data = await invoke({ action: 'lookup', draftId });
      if (data?.reconnectRequired) { window.dispatchEvent(new Event('hubspot-reconnect-required')); return; }
      if (data?.connected === false) { toast.error('HubSpot is not connected.'); return; }
      setContact(data.contact as Contact);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <Button size="sm" variant="outline" onClick={check} disabled={busy}>{busy ? 'Checking…' : 'Check HubSpot'}</Button>
      {contact && (
        <span className="text-foreground">
          {contact.noEmail ? 'No email address to look up.'
            : !contact.found ? 'Not in your HubSpot yet.'
            : `Already in your HubSpot${contact.stage ? ` · stage: ${contact.stage}` : ''}${contact.leadStatus ? ` · lead status: ${contact.leadStatus}` : ''}${contact.lastContacted ? ` · last contacted ${contact.lastContacted}` : ''}.`}
        </span>
      )}
    </div>
  );
};
