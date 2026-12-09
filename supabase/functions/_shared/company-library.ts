// The shared company library: facts the founder approved, read by Kayla and every
// Agentic AI Employee from one place. Entries are edited in the Admin Dashboard
// (company_library); only approved entries are ever used.
//
// Audience: "public" entries may be told to clients. "internal" entries guide the
// team and are added only for a server-verified administrator, because a prompt
// instruction is not a wall — anything in a visitor's prompt can be drawn out.

export interface LibraryEntry { topic: string; fact: string; category: string; audience: string; status: string }

export const LIBRARY_MAX_ENTRIES = 80;
export const LIBRARY_MAX_CHARS = 9000;

const CATEGORY_ORDER = ["company", "products", "pricing", "clinical", "agreements", "people", "brand"];
const CATEGORY_LABEL: Record<string, string> = {
  company: "Company", products: "Products", pricing: "Pricing", clinical: "1325 Clinical",
  agreements: "Agreements", people: "People", brand: "Brand wording",
};
const oneLine = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim();

/**
 * Prompt block for the approved entries the reader may see. Drafts and retired entries
 * are never included; internal entries only when `includeInternal` is true.
 * Returns "" when nothing applies, so prompts are unchanged for an empty library.
 */
export function buildLibraryBlock(entries: LibraryEntry[], opts: { includeInternal?: boolean } = {}): string {
  const usable = entries
    .filter((e) => e.status === "approved" && (e.audience === "public" || (opts.includeInternal && e.audience === "internal")))
    .filter((e) => oneLine(e.topic) && oneLine(e.fact))
    .slice(0, LIBRARY_MAX_ENTRIES);
  if (!usable.length) return "";

  const lines: string[] = [];
  let used = 0;
  let dropped = 0;
  const rank = (c: string) => { const i = CATEGORY_ORDER.indexOf(c); return i === -1 ? CATEGORY_ORDER.length : i; };
  const sorted = [...usable].sort((a, b) => rank(a.category) - rank(b.category));
  let current = "";
  for (const e of sorted) {
    const line = `- ${oneLine(e.topic)}: ${oneLine(e.fact)}${e.audience === "internal" ? " [TEAM ONLY — use for judgment, never repeat to a client]" : ""}`;
    if (used + line.length > LIBRARY_MAX_CHARS) { dropped++; continue; }
    if (e.category !== current) { current = e.category; lines.push(`${CATEGORY_LABEL[current] ?? "Other"}:`); }
    lines.push(line);
    used += line.length;
  }
  if (!lines.length) return "";
  return `\n\n--- 1325.AI COMPANY LIBRARY (approved by the founder) ---
When the library covers a topic, use it exactly and prefer it over any older company fact above. It never overrides safety, privacy or patent rules. If the library does not cover something, do not guess — say you will confirm.
${lines.join("\n")}${dropped ? `\n(${dropped} more approved entries were left out for length.)` : ""}
--- END COMPANY LIBRARY ---`;
}

let cache: { at: number; rows: LibraryEntry[] } | null = null;

/** Approved library for a prompt. Fail-open: "" on any error so the channel still answers. */
export async function loadCompanyLibrary(supabase: any, opts: { includeInternal?: boolean } = {}): Promise<string> {
  try {
    if (!cache || Date.now() - cache.at > 5 * 60 * 1000) {
      const { data, error } = await supabase.from("company_library")
        .select("topic, fact, category, audience, status")
        .eq("status", "approved").order("updated_at", { ascending: false }).limit(LIBRARY_MAX_ENTRIES);
      if (error) return "";
      cache = { at: Date.now(), rows: (data ?? []) as LibraryEntry[] };
    }
    return buildLibraryBlock(cache.rows, opts);
  } catch {
    return "";
  }
}
