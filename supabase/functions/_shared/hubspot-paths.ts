// Every HubSpot address the app uses, copied from HubSpot's list of endpoints that accept a
// user's own sign-in. A version change is a one-line edit here.
const VERSION = "2026-09";

export const HUBSPOT_EMAIL = /^[^\s@'"<>\\/?#%&]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
/** The few contact fields the screen shows. Names read from the portal's own contact fields. */
export const CONTACT_FIELDS = ["lifecyclestage", "hs_lead_status", "notes_last_contacted"] as const;

/** Read one contact by email address. Null when the address is not a plain email. */
export function contactByEmailPath(email: string | null | undefined): string | null {
  const address = String(email ?? "").trim().toLowerCase();
  if (!HUBSPOT_EMAIL.test(address)) return null;
  return `/crm/objects/${VERSION}/contacts/${encodeURIComponent(address)}?idProperty=email&properties=${CONTACT_FIELDS.join(",")}`;
}

export interface ContactSummary { found: boolean; stage: string | null; leadStatus: string | null; lastContacted: string | null }

/** Keep only what the screen needs; everything else HubSpot returns is dropped on the server. */
export function contactSummary(body: unknown): ContactSummary {
  const p = ((body as any)?.properties ?? {}) as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 60) : null);
  const when = text(p.notes_last_contacted);
  return {
    found: true,
    stage: text(p.lifecyclestage),
    leadStatus: text(p.hs_lead_status),
    lastContacted: when && Number.isFinite(Date.parse(when)) ? new Date(Date.parse(when)).toISOString().slice(0, 10) : null,
  };
}

/** Sites the app may be opened from; used for the sign-in return address and browser access. */
export function allowedOrigin(origin: string | null | undefined): string | null {
  if (!origin) return null;
  try {
    const u = new URL(origin);
    if (u.origin !== origin) return null;
    const host = u.hostname;
    if (u.protocol === "https:" && (host === "1325.ai" || host === "www.1325.ai" || host.endsWith(".lovable.app") || host.endsWith(".lovableproject.com"))) return origin;
    if (u.protocol === "http:" && host === "localhost") return origin;
    return null;
  } catch {
    return null;
  }
}

/** The app's own addresses. HubSpot sign-in may only return to one of these, never to another project. */
const RETURN_HOSTS = new Set([
  "1325.ai",
  "www.1325.ai",
  "circulate-black-wealth-hub.lovable.app",
  "id-preview--e4235560-3b6b-4780-b91c-854366c7682f.lovable.app",
  "e4235560-3b6b-4780-b91c-854366c7682f.lovableproject.com",
]);
export function returnOrigin(origin: string | null | undefined): string | null {
  if (!origin) return null;
  try {
    const u = new URL(origin);
    return u.origin === origin && u.protocol === "https:" && RETURN_HOSTS.has(u.hostname) ? origin : null;
  } catch {
    return null;
  }
}
