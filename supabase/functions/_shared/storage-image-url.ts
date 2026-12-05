// Image URLs sent to the paid AI service must point at this project's own
// file storage, so callers can't make the AI fetch arbitrary web addresses.
export function isOwnStorageImageUrl(raw: unknown): raw is string {
  if (typeof raw !== "string" || raw.length > 2048) return false;
  const base = Deno.env.get("SUPABASE_URL");
  if (!base) return false;
  try {
    const u = new URL(raw);
    const own = new URL(base);
    return u.protocol === "https:" && u.host === own.host &&
      u.pathname.startsWith("/storage/v1/object/");
  } catch {
    return false;
  }
}
