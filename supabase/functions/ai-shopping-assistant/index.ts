import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { foldHistory } from "../_shared/safe-history.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { loadKaylaModels } from "../_shared/kayla-models.ts";
import { fetchAIWithRetry, buildAgentBrandBlock, buildKaylaSystemPrompt, buildClinicalPersonaBlock, loadApprovedImprovements } from "../_shared/kayla-brain.ts";
import { loadCompanyLibrary } from "../_shared/company-library.ts";
import { gatherLiveGrounding, NEEDS_LIVE_FACTS } from "../_shared/kayla-grounding.ts";
import { foldUntrustedHistory } from "../_shared/untrusted-history.ts";
import { premiumChatAnswer, textToChatSSE, wantsPremium } from "../_shared/kayla-deep.ts";
import { assessChat, fixedReplyStream, loadRecentSafetyEvents, logSafetyEvent, withSafetyNote } from "../_shared/kayla-harm-stages.ts";

// Simple per-caller throttle so the public shopping assistant cannot be used
// to burn paid AI credits. Guests get a small allowance; signed-in users more.
const RATE_WINDOW_MS = 10 * 60 * 1000;
const GUEST_LIMIT = 12;
const USER_LIMIT = 60;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function allowRequest(key: string, limit: number): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  if (bucket.count >= limit) return false;
  bucket.count += 1;
  return true;
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version, x-csrf-token",
};

// US states + common abbreviations to detect location intent
const US_STATES: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA",
  colorado: "CO", connecticut: "CT", delaware: "DE", florida: "FL", georgia: "GA",
  hawaii: "HI", idaho: "ID", illinois: "IL", indiana: "IN", iowa: "IA",
  kansas: "KS", kentucky: "KY", louisiana: "LA", maine: "ME", maryland: "MD",
  massachusetts: "MA", michigan: "MI", minnesota: "MN", mississippi: "MS",
  missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV",
  "new hampshire": "NH", "new jersey": "NJ", "new mexico": "NM", "new york": "NY",
  "north carolina": "NC", "north dakota": "ND", ohio: "OH", oklahoma: "OK",
  oregon: "OR", pennsylvania: "PA", "rhode island": "RI", "south carolina": "SC",
  "south dakota": "SD", tennessee: "TN", texas: "TX", utah: "UT", vermont: "VT",
  virginia: "VA", washington: "WA", "west virginia": "WV", wisconsin: "WI",
  wyoming: "WY", "district of columbia": "DC",
};

// Common words to ignore when extracting search terms
const STOPWORDS = new Set([
  "find","show","me","a","an","the","best","top","good","great","near","in","on","at","for",
  "any","some","please","can","you","i","want","need","looking","look","get","tell","about",
  "what","where","is","are","there","do","does","help","with","and","or","of","to","my",
  "black","owned","business","businesses","shop","shops","store","stores","place","places",
  "kayla","hi","hello","hey","thanks","thank"
]);

function extractSearchSignals(text: string) {
  const lower = (text || "").toLowerCase();

  // City detection: "in <City>" or "<City>, <ST>" — stop at state names so
  // "in Chicago Illinois" parses to city="chicago", state="IL".
  let city: string | null = null;
  const stateNamesAlt = Object.keys(US_STATES).join("|");
  const inRegex = new RegExp(
    `\\bin\\s+([a-z][a-z\\s\\.'-]{2,30}?)(?:[,\\.\\?!]|\\s+(?:${stateNamesAlt}|[a-z]{2}\\b|area|zone|today|tonight|please|tomorrow)|$)`,
  );
  const inMatch = lower.match(inRegex);
  if (inMatch) city = inMatch[1].trim();
  const cityComma = lower.match(/\b([a-z][a-z\s'-]{2,25}),\s*([a-z]{2})\b/);
  if (cityComma) city = cityComma[1].trim();

  // State detection
  let state: string | null = null;
  for (const [name, abbr] of Object.entries(US_STATES)) {
    if (lower.includes(` ${name} `) || lower.endsWith(` ${name}`) || lower.includes(`, ${name}`)) {
      state = abbr;
      break;
    }
  }
  const stateAbbrMatch = lower.match(/\b([a-z]{2})\b\s*$/);
  if (!state && stateAbbrMatch) {
    const guess = stateAbbrMatch[1].toUpperCase();
    if (Object.values(US_STATES).includes(guess)) state = guess;
  }

  // Keyword extraction (drop stopwords + the city/state we already pulled)
  const tokens = lower
    .replace(/[^\w\s]/g, " ")
    .split(/\s+/)
    .filter(t => t && !STOPWORDS.has(t) && !US_STATES[t] && t.length > 2);
  if (city) {
    for (const w of city.split(/\s+/)) {
      const idx = tokens.indexOf(w);
      if (idx >= 0) tokens.splice(idx, 1);
    }
  }
  const keywords = tokens.slice(0, 5);

  return { city: city || null, state, keywords };
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const startedAt = Date.now();
  let runStatus: "success" | "error" = "success";
  let runDetails: Record<string, unknown> = {};

  try {
    const { messages, sessionId, mode } = await req.json();
    // No clinical free text, voice, persistence or model calls in this fictional-only environment.
    if (mode === 'clinical' || (req.headers.get('origin') ?? '').includes('health.1325.ai')) {
      return new Response(JSON.stringify({ error: 'Clinical chat is unavailable. Use the built-in fictional source review inside the approved preview.' }), { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    const clinicalBlock = mode === "clinical" ? buildClinicalPersonaBlock() : "";
    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return new Response(JSON.stringify({ error: "messages array is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, serviceKey) as any;

    // Try to identify the caller (only persists sessions if logged in)
    let userId: string | null = null;
    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    if (token && token !== Deno.env.get("SUPABASE_ANON_KEY")) {
      try {
        const { data: { user } } = await supabase.auth.getUser(token);
        if (user) userId = user.id;
      } catch { /* anonymous */ }
    }

    const callerIp = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
    if (!allowRequest(userId ? `u:${userId}` : `ip:${callerIp}`, userId ? USER_LIMIT : GUEST_LIMIT)) {
      return new Response(JSON.stringify({ error: "Too many requests. Please wait a few minutes or sign in." }), {
        status: 429,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Harm-stage engine: fixed rules decide before any AI runs.
    const safety = assessChat(messages, await loadRecentSafetyEvents(supabase, userId));
    await logSafetyEvent(supabase, userId, "shopping-assistant", safety);
    if (safety.action === "replace" && safety.fixedReply) {
      return new Response(fixedReplyStream(safety.fixedReply), {
        headers: { ...corsHeaders, "Content-Type": "text/event-stream" },
      });
    }

    // Pull the user's most recent message and extract intent
    const lastUser = [...messages].reverse().find((m: any) => m.role === "user")?.content || "";
    const { city, state, keywords } = extractSearchSignals(String(lastUser));

    // Build a relevance-aware business query
    let relevantBusinesses: any[] = [];
    if (city || state || keywords.length > 0) {
      let q = supabase
        .from("businesses")
        .select("name, category, city, state, description, average_rating, website")
        .in("listing_status", ["live", "active"])
        .limit(25);

      if (city) q = q.ilike("city", `%${city}%`);
      if (state) q = q.eq("state", state);
      if (keywords.length > 0) {
        // Match category OR name OR description against any keyword
        const ors = keywords.flatMap(k => [
          `category.ilike.%${k}%`,
          `name.ilike.%${k}%`,
          `description.ilike.%${k}%`,
        ]).join(",");
        q = q.or(ors);
      }
      q = q.order("average_rating", { ascending: false, nullsFirst: false });
      const { data } = await q;
      relevantBusinesses = data || [];
    }

    // Only fall back to a "popular" set when the person is actually looking for
    // a business. Greetings and company questions skip the directory entirely,
    // which keeps those replies fast.
    const isBusinessSearch = Boolean(city || state || keywords.length > 0);
    let popular: any[] = [];
    if (isBusinessSearch && relevantBusinesses.length < 10) {
      const { data } = await supabase
        .from("businesses")
        .select("name, category, city, state, description, average_rating, website")
        .in("listing_status", ["live", "active"])
        .order("average_rating", { ascending: false, nullsFirst: false })
        .limit(12);
      popular = data || [];
    }

    const merged = [...relevantBusinesses];
    const seen = new Set(merged.map(b => b.name));
    for (const b of popular) {
      if (!seen.has(b.name)) { merged.push(b); seen.add(b.name); }
      if (merged.length >= 15) break;
    }

    const businessContext = !isBusinessSearch
      ? "(No directory search was needed for this message — answer from platform knowledge.)"
      : merged.length
        ? merged.slice(0, 15).map((b: any) =>
            `• ${b.name} — ${b.category || "General"} — ${b.city || "?"}, ${b.state || "?"}` +
            (b.average_rating ? ` ★${Number(b.average_rating).toFixed(1)}` : "") +
            (b.website ? ` — ${b.website}` : "") +
            (b.description ? `\n   ${String(b.description).substring(0, 100)}` : "")
          ).join("\n")
        : "No matching businesses in the directory snapshot.";

    runDetails = {
      session_id: sessionId || null,
      user_id: userId,
      query: lastUser,
      parsed: { city, state, keywords },
      relevant_count: relevantBusinesses.length,
      total_context: merged.length,
    };

    // Shoppers are visitors: approved public library entries only.
    const approvedLessons = (await loadCompanyLibrary(supabase)) + await loadApprovedImprovements(supabase);
    const systemPrompt = `⚠️ ABSOLUTE BRAND RULE — READ FIRST: The product is named **1325.AI**. You MUST refer to it as "1325.AI" in every response. NEVER say "Mansa Musa Marketplace directory", "Mansa Musa Marketplace website", or "the Mansa Musa Marketplace" as the product name. "Mansa Musa Marketplace" is ONLY the parent brand and may appear ONLY as a parenthetical aside, e.g. "1325.AI (also known as Mansa Musa Marketplace)". Default to just "1325.AI". Violating this rule is a critical error.

You are Kayla, the AI shopping assistant for **1325.AI** — the premier directory of Black-owned businesses (also known as Mansa Musa Marketplace).

PARSED USER INTENT:
- City filter: ${city || "(none)"}
- State filter: ${state || "(none)"}
- Keywords: ${keywords.length ? keywords.join(", ") : "(none)"}

LIVE BUSINESS RESULTS FROM 1325.AI DIRECTORY${relevantBusinesses.length ? ` (${relevantBusinesses.length} matched the user's request)` : ""}:
${businessContext}

INSTRUCTIONS:
- ALWAYS use the LIVE BUSINESS RESULTS above to answer. Recommend 2–4 specific businesses by name when the user asks for a category or location.
- If the user asked for a city/state and we returned matches, name them. Do NOT say "I don't have listings" when results are present above.
- If we have NO matches for that exact city, say so honestly and suggest the closest alternatives from the list, then point them to the full directory at /directory.
- Never invent businesses, websites, or details that aren't in the list above.
- Keep replies tight: 2–4 sentences plus a short bullet list of recommendations when applicable.
- Use markdown for emphasis and lists. Always say "1325.AI" — never "Mansa Musa Marketplace" alone.
- The LIVE BUSINESS RESULTS above are a DIRECTORY SEARCH ONLY. Questions about 1325.AI itself — the founder and leadership, the company, plans and pricing, how booking or loyalty works, the AI team, pages and links — are answered from the PLATFORM KNOWLEDGE below, NEVER from the directory results. Never say you have "no record" of a person or topic that the platform knowledge covers (for example the founder, Thomas D. Bowling).`;

    // ONE BRAIN: hard questions (strategy, money, legal, forecasts) and questions
    // needing current facts get the same premium brain, live web lookups and
    // self-check as the main chat.
    const lastText = String(lastUser || "");
    const needsLive = NEEDS_LIVE_FACTS.test(lastText);
    // Deeper paid answers and live web lookups are for signed-in members; guests get the everyday answer.
    if (userId && (needsLive || wantsPremium("complex", lastText))) {
      try {
        const grounding = await gatherLiveGrounding({
          supabase, question: lastText, lovableApiKey: LOVABLE_API_KEY, userId: userId || null, forceWeb: needsLive,
        });
        const fullPrompt = systemPrompt + "\n\n--- PLATFORM KNOWLEDGE ---\n" + buildKaylaSystemPrompt({}) + buildAgentBrandBlock() + approvedLessons + clinicalBlock + (grounding.block || "") + (safety.systemNote ?? "");
        const premium = await premiumChatAnswer({
          systemPrompt: fullPrompt,
          messages: foldUntrustedHistory(messages, 10),
          lovableApiKey: LOVABLE_API_KEY,
          label: "shopping-premium",
        });
        if (premium) {
          runDetails.premium = true;
          runDetails.self_checked = premium.reviewed;
          runDetails.grounding = grounding.calls.map((c) => c.tool);
          await logRun(supabase, "kayla-shopping", "success", startedAt, runDetails);
          return new Response(withSafetyNote(textToChatSSE(premium.text, "premium"), safety.prependText), {
            headers: { ...corsHeaders, "Content-Type": "text/event-stream" },
          });
        }
      } catch (e) {
        console.warn("[shopping] premium path failed, using fast path", e);
      }
    }

    const response = await fetchAIWithRetry("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: (await loadKaylaModels(supabase)).quick,
        messages: [
          { role: "system", content: systemPrompt + "\n\n--- PLATFORM KNOWLEDGE ---\n" + buildKaylaSystemPrompt({ compact: true }) + buildAgentBrandBlock() + approvedLessons + clinicalBlock + (safety.systemNote ?? "") },
          // Callers may only speak as the user or assistant — never 'system'.
          ...foldUntrustedHistory(messages, 10),
        ],
        stream: true,
      }),
    });

    if (!response.ok) {
      runStatus = "error";
      runDetails.http_status = response.status;
      if (response.status === 429) {
        await logRun(supabase, "kayla-shopping", runStatus, startedAt, runDetails);
        return new Response(JSON.stringify({ error: "Rate limit exceeded. Please try again in a moment." }), {
          status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        await logRun(supabase, "kayla-shopping", runStatus, startedAt, runDetails);
        return new Response(JSON.stringify({ error: "AI service credits exhausted." }), {
          status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const text = await response.text();
      console.error("AI gateway error:", response.status, text);
      runDetails.error = text.slice(0, 500);
      await logRun(supabase, "kayla-shopping", runStatus, startedAt, runDetails);
      return new Response(JSON.stringify({ error: "AI service error" }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Tee the upstream stream: one branch goes back to the client, the other we
    // accumulate so we can persist the assistant reply after streaming completes.
    const [clientStream, persistStream] = response.body!.tee();

    // Fire-and-forget: persist session + log the run after the stream finishes.
    (async () => {
      try {
        const reader = persistStream.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let assistantText = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let nl: number;
          while ((nl = buffer.indexOf("\n")) !== -1) {
            const raw = buffer.slice(0, nl);
            buffer = buffer.slice(nl + 1);
            const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
            if (!line.startsWith("data: ")) continue;
            const json = line.slice(6).trim();
            if (json === "[DONE]") continue;
            try {
              const parsed = JSON.parse(json);
              const c = parsed.choices?.[0]?.delta?.content;
              if (c) assistantText += c;
            } catch { /* ignore */ }
          }
        }

        runDetails.assistant_chars = assistantText.length;

        // Persist session only when we know the user
        if (userId) {
          const fullMessages = [...messages, { role: "assistant", content: assistantText }];
          const title = (messages.find((m: any) => m.role === "user")?.content || "Chat").slice(0, 80);
          if (sessionId) {
            await supabase.from("ai_chat_sessions").update({
              messages: fullMessages,
              updated_at: new Date().toISOString(),
            }).eq("id", sessionId).eq("user_id", userId);
          } else {
            await supabase.from("ai_chat_sessions").insert({
              user_id: userId,
              title,
              messages: fullMessages,
            });
          }
        }

        await logRun(supabase, "kayla-shopping", "success", startedAt, runDetails);
      } catch (e) {
        console.error("Persist/log error:", e);
        await logRun(supabase, "kayla-shopping", "error", startedAt, {
          ...runDetails,
          persist_error: e instanceof Error ? e.message : String(e),
        });
      }
    })();

    return new Response(withSafetyNote(clientStream, safety.prependText), {
      headers: { ...corsHeaders, "Content-Type": "text/event-stream" },
    });
  } catch (e) {
    console.error("ai-shopping-assistant error:", e);
    try {
      const supabase = createClient(
        Deno.env.get("SUPABASE_URL")!,
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      ) as any;
      await logRun(supabase, "kayla-shopping", "error", startedAt, {
        ...runDetails,
        error: e instanceof Error ? e.message : String(e),
      });
    } catch { /* swallow */ }
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});

async function logRun(
  supabase: any,
  agent: string,
  status: "success" | "error",
  startedAt: number,
  details: Record<string, unknown>,
) {
  try {
    const now = new Date();
    await supabase.from("kayla_run_log").insert({
      agent_name: agent,
      run_status: status,
      started_at: new Date(startedAt).toISOString(),
      completed_at: now.toISOString(),
      duration_ms: Date.now() - startedAt,
      details,
    });
  } catch (e) {
    console.error("kayla_run_log insert failed:", e);
  }
}
