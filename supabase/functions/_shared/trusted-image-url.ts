/**
 * Only images stored in this project's own file storage may be sent to the AI
 * gateway, so callers cannot make the paid gateway fetch arbitrary sites.
 */
export function isTrustedImageUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2000) return false;
  try {
    const url = new URL(value);
    const storageHost = new URL(Deno.env.get("SUPABASE_URL") ?? "").hostname;
    return url.protocol === "https:" && url.hostname === storageHost &&
      url.pathname.startsWith("/storage/v1/object/");
  } catch {
    return false;
  }
}
