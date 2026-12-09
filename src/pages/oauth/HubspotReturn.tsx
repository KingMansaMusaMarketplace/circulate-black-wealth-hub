import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

// Landing page for the HubSpot sign-in window. It passes the one-time code to the server,
// tells the page that opened it how it went, and closes. No HubSpot data is shown here.
export default function HubspotReturn() {
  const [message, setMessage] = useState('Finishing the HubSpot connection…');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const notifyOpenerAndClose = (type: 'appUserConnectorOAuthComplete' | 'appUserConnectorOAuthFailed', reason?: string) => {
      window.opener?.postMessage({ type, connectorId: 'hubspot', reason }, window.location.origin);
      window.close();
    };
    if (params.get('success') !== 'true') {
      setMessage('HubSpot was not connected. You can close this window and try again.');
      notifyOpenerAndClose('appUserConnectorOAuthFailed');
      return;
    }
    const code = params.get('code');
    if (!code) {
      if (params.get('offline_access_allowed') === 'false') {
        const reason = 'This connection cannot be used yet: a workspace admin must enable offline access for HubSpot in the workspace connector settings.';
        setMessage(reason);
        window.opener?.postMessage({ type: 'appUserConnectorOAuthFailed', connectorId: 'hubspot', reason }, window.location.origin);
        return;
      }
      setMessage('HubSpot finished without a confirmation code. Please try again.');
      notifyOpenerAndClose('appUserConnectorOAuthFailed');
      return;
    }
    void supabase.functions
      .invoke('hubspot-tracker', { body: { action: 'complete', code } })
      .then(({ data, error }) => {
        if (error || data?.error) throw new Error('complete failed');
        notifyOpenerAndClose('appUserConnectorOAuthComplete');
      })
      .catch(() => {
        setMessage('The HubSpot connection could not be finished. Please try again.');
        notifyOpenerAndClose('appUserConnectorOAuthFailed');
      });
  }, []);

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-6">
      <p className="max-w-sm text-center text-sm text-foreground">{message}</p>
    </main>
  );
}
