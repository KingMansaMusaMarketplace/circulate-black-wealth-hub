// hubspot-tracker
// Lets a signed-in administrator connect their own HubSpot login and check whether a person
// from Client Drafts is already a contact there. Read-only: nothing is added to or changed in
// HubSpot. The HubSpot handle stays on the server, encrypted; the browser only ever receives
// "found / stage / lead status / last contacted".

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { z } from "https://esm.sh/zod@3.23.8";
import { requireAdmin } from "../_shared/auth-guard.ts";
import { appUserReconnectRequired, authorizeAppUserOAuth, callAsAppUser, disconnectAppUser, exchangeAppUserOAuthCode } from "../_shared/appUserConnector.ts";
import { deleteConnectionForUser, getConnectionKeyForUser, saveConnectionKeyForUser } from "../_shared/appUserConnections.ts";
import { HUBSPOT_SCOPES } from "../_shared/appUserScopes.ts";
import { allowedOrigin, contactByEmailPath, contactSummary, returnOrigin } from "../_shared/hubspot-paths.ts";

const GATEWAY_BASE_URL = "https://connector-gateway.lovable.dev";
const CONNECTOR = "hubspot";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("status") }),
  z.object({ action: z.literal("start"), origin: z.string().max(200) }),
  z.object({ action: z.literal("complete"), code: z.string().min(8).max(2000) }),
  z.object({ action: z.literal("disconnect") }),
  z.object({ action: z.literal("lookup"), draftId: z.string().uuid() }),
]);

Deno.serve(async (req) => {
  // Browser access is limited to the company's own sites.
  const origin = allowedOrigin(req.headers.get("Origin"));
  const corsHeaders: Record<string, string> = {
    "Access-Control-Allow-Origin": origin ?? "https://1325.ai",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-csrf-token",
    "Vary": "Origin",
  };
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const auth = await requireAdmin(req, corsHeaders);
  if (!auth.authenticated || !auth.userId) return json({ error: auth.error ?? "Unauthorized" }, auth.status ?? 401);
  const userId = auth.userId;

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
  const body = parsed.data;

  try {
    const clientAPIKey = Deno.env.get("HUBSPOT_APP_USER_CONNECTOR_CLIENT_API_KEY");
    const ready = !!clientAPIKey && !!Deno.env.get("APP_USER_CONNECTION_KEY_SECRET");

    if (body.action === "status") {
      if (!ready) return json({ ready: false, connected: false });
      return json({ ready: true, connected: !!(await getConnectionKeyForUser(userId, CONNECTOR)) });
    }

    if (!ready) return json({ error: "HubSpot setup is not finished yet, so it cannot be connected." }, 503);

    if (body.action === "start") {
      const from = returnOrigin(body.origin);
      if (!from) return json({ error: "HubSpot can only be connected from the 1325.AI site." }, 400);
      const { authorizationUrl } = await authorizeAppUserOAuth({
        gatewayBaseUrl: GATEWAY_BASE_URL, connectorId: CONNECTOR, appUserId: userId, clientAPIKey: clientAPIKey!,
        returnUrl: new URL("/oauth/hubspot/return", from).toString(),
        credentialsConfiguration: { scopes: HUBSPOT_SCOPES },
      });
      return json({ authorizationUrl });
    }

    if (body.action === "complete") {
      const { connectionAPIKey, connectorId } = await exchangeAppUserOAuthCode(GATEWAY_BASE_URL, body.code);
      if (connectorId !== CONNECTOR) return json({ error: "The sign-in returned the wrong service." }, 400);
      await saveConnectionKeyForUser(userId, CONNECTOR, connectionAPIKey);
      return json({ ok: true });
    }

    const connectionAPIKey = await getConnectionKeyForUser(userId, CONNECTOR);

    if (body.action === "disconnect") {
      if (connectionAPIKey) {
        await disconnectAppUser({ gatewayBaseUrl: GATEWAY_BASE_URL, connectionAPIKey, connectorId: CONNECTOR });
        await deleteConnectionForUser(userId, CONNECTOR);
      }
      return json({ ok: true });
    }

    // lookup: the address comes from the saved draft, never from the browser.
    if (!connectionAPIKey) return json({ connected: false });
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!) as any;
    const { data: draft, error } = await admin.from("kayla_client_drafts").select("client_email").eq("id", body.draftId).maybeSingle();
    if (error) return json({ error: "The draft could not be read." }, 500);
    const path = contactByEmailPath(draft?.client_email);
    if (!path) return json({ connected: true, contact: { found: false, noEmail: true } });

    const res = await callAsAppUser({ gatewayBaseUrl: GATEWAY_BASE_URL, connectionAPIKey, connectorId: CONNECTOR, path, requiredScopes: HUBSPOT_SCOPES, init: { method: "GET" } });
    if (await appUserReconnectRequired(res)) return json({ connected: false, reconnectRequired: true });
    if (res.status === 404) return json({ connected: true, contact: { found: false } });
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 300);
      console.error(`hubspot lookup failed [${res.status}]: ${detail}`);
      return json({ error: "HubSpot did not answer the lookup.", status: res.status, details: detail }, 502);
    }
    return json({ connected: true, contact: contactSummary(await res.json()) });
  } catch (e) {
    console.error("hubspot-tracker failed:", (e as Error).message);
    return json({ error: "Something went wrong with HubSpot. Nothing was changed." }, 500);
  }
});
