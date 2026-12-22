import { decisionLinks, decisionButtonsHtml } from "../_shared/email-decision-token.ts";
// Verify Business Submission
// Kayla-powered verification: checks website live, matches address/phone,
// looks for Black-owned signals across the web, and scores confidence.
// Runs once on submit for brand-new submissions; re-runs and results are admin-only.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { fetchAIWithRetry, buildAgentBrandBlock } from "../_shared/kayla-brain.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-csrf-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface KaylaCheck {
  name: string;
  status: "pass" | "warn" | "fail";
  detail: string;
}

// SSRF guard: only allow public http(s) hosts. Block private/loopback/
// link-local ranges and cloud metadata endpoints. Resolves DNS and re-checks
// each resolved IP so DNS-rebinding tricks can't slip past.
function isPrivateIPv4(ip: string): boolean {
  const parts = ip.split(".").map((p) => parseInt(p, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
  const [a, b] = parts;
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 0) return true;
  if (a === 169 && b === 254) return true; // link-local + AWS/GCP metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast/reserved
  return false;
}

function isPrivateIPv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === "::1" || lower === "::") return true;
  if (lower.startsWith("fc") || lower.startsWith("fd")) return true; // ULA
  if (lower.startsWith("fe80")) return true; // link-local
  if (lower.startsWith("::ffff:")) {
    // IPv4-mapped
    const v4 = lower.split("::ffff:")[1];
    return isPrivateIPv4(v4);
  }
  return false;
}

async function assertPublicUrl(rawUrl: string): Promise<void> {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    throw new Error("Invalid URL");
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new Error("Only http(s) URLs are allowed");
  }
  const host = u.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "metadata.google.internal" ||
    host.endsWith(".internal")
  ) {
    throw new Error("Host is not publicly reachable");
  }
  // Resolve DNS and verify every resolved address is public
  try {
    const records = await Promise.allSettled([
      Deno.resolveDns(host, "A"),
      Deno.resolveDns(host, "AAAA"),
    ]);
    const ips: string[] = [];
    for (const r of records) {
      if (r.status === "fulfilled") ips.push(...r.value);
    }
    if (ips.length === 0) {
      // Host might already be a literal IP
      if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) ips.push(host);
      else if (host.includes(":")) ips.push(host);
      else throw new Error("Could not resolve host");
    }
    for (const ip of ips) {
      if (ip.includes(":") ? isPrivateIPv6(ip) : isPrivateIPv4(ip)) {
        throw new Error("Host resolves to a private/internal address");
      }
    }
  } catch (err: any) {
    throw new Error(err?.message ?? "DNS resolution failed");
  }
}


// Fetch a public page, re-checking every redirect hop so a site cannot bounce us to an internal address.
async function fetchPublic(url: string, signal: AbortSignal): Promise<Response> {
  let current = url;
  for (let hop = 0; hop < 4; hop++) {
    await assertPublicUrl(current);
    const res = await fetch(current, {
      method: "GET",
      redirect: "manual",
      signal,
      headers: { "User-Agent": "MansaMusaBot/1.0 (+https://1325.ai)" },
    });
    if (res.status < 300 || res.status >= 400) return res;
    const next = res.headers.get("location");
    await res.body?.cancel();
    if (!next) return res;
    current = new URL(next, current).toString();
  }
  throw new Error("Too many redirects");
}

async function checkWebsiteLive(url: string): Promise<KaylaCheck> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetchPublic(url, ctrl.signal);
    clearTimeout(t);
    if (res.ok) {
      return {
        name: "Website is live",
        status: "pass",
        detail: `HTTP ${res.status} — site loads successfully.`,
      };
    }
    return {
      name: "Website is live",
      status: "warn",
      detail: `HTTP ${res.status} — site returned an error status.`,
    };
  } catch (err: any) {
    return {
      name: "Website is live",
      status: "fail",
      detail: `Could not reach site: ${err?.message ?? "unknown error"}`,
    };
  }
}

async function fetchSiteText(url: string): Promise<string> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetchPublic(url, ctrl.signal);
    clearTimeout(t);
    if (!res.ok) return "";
    const html = await res.text();
    // Strip tags cheaply
    return html
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .toLowerCase()
      .slice(0, 20000);
  } catch {
    return "";
  }
}

function checkPhoneOnSite(text: string, phone: string): KaylaCheck {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 7) {
    return { name: "Phone on website", status: "warn", detail: "Phone too short to verify." };
  }
  const last7 = digits.slice(-7);
  return text.replace(/\D/g, "").includes(last7)
    ? { name: "Phone on website", status: "pass", detail: `Found matching phone (${last7}) on site.` }
    : { name: "Phone on website", status: "warn", detail: "Phone number not found on the site." };
}

function checkCityOnSite(text: string, city: string, state: string): KaylaCheck {
  const c = city.toLowerCase().trim();
  const s = state.toLowerCase().trim();
  const cityHit = text.includes(c);
  const stateHit = text.includes(s);
  if (cityHit && stateHit) {
    return { name: "Location on website", status: "pass", detail: `Found "${city}" and "${state}" on site.` };
  }
  if (cityHit || stateHit) {
    return {
      name: "Location on website",
      status: "warn",
      detail: `Only partial match — city:${cityHit} state:${stateHit}`,
    };
  }
  return { name: "Location on website", status: "warn", detail: "City/state not found on site." };
}

function checkBlackOwnedSignals(text: string, businessName: string): KaylaCheck {
  const signals = [
    "black-owned", "black owned", "african american", "african-american",
    "hbcu", "black entrepreneur", "black business", "minority-owned",
    "minority owned", "mbe certified", "nmsdc",
  ];
  const found = signals.filter((s) => text.includes(s));
  if (found.length >= 2) {
    return {
      name: "Black-owned signals",
      status: "pass",
      detail: `Found ${found.length} on-site signals: ${found.slice(0, 3).join(", ")}`,
    };
  }
  if (found.length === 1) {
    return {
      name: "Black-owned signals",
      status: "warn",
      detail: `Only 1 signal found on site: "${found[0]}". Manual review recommended.`,
    };
  }
  return {
    name: "Black-owned signals",
    status: "warn",
    detail: `No explicit Black-owned signals on ${businessName}'s site. Verify manually via web search.`,
  };
}

async function askKaylaForVerdict(
  submission: any,
  siteExcerpt: string,
): Promise<{ score: number; summary: string } | null> {
  const key = Deno.env.get("LOVABLE_API_KEY");
  if (!key) return null;

  const prompt = `You are Kayla, the AI verification agent for the Mansa Musa Marketplace / 1325.AI directory of Black-owned businesses.

Evaluate this business submission and return a JSON verdict.

SUBMISSION:
- Business: ${submission.business_name}
- Website: ${submission.website}
- Owner: ${submission.owner_name}
- Location: ${submission.city}, ${submission.state}
- Category: ${submission.category}
- Phone: ${submission.phone}
- Email: ${submission.email}

WEBSITE CONTENT (excerpt):
${siteExcerpt.slice(0, 4000) || "(website content could not be fetched)"}

Return ONLY valid JSON in this exact shape (no markdown, no code fences):
{"score": <integer 0-100>, "summary": "<2-3 sentence verdict for the human admin>"}

Scoring guide:
- 80-100: Website clearly matches the business, category fits, Black-owned strongly indicated
- 60-79: Business appears legitimate but Black-owned status needs manual confirmation
- 40-59: Some red flags (mismatched info, generic site, no Black-owned signals)
- 0-39: Likely spam, fraud, or unrelated business`;

  try {
    const res = await fetchAIWithRetry("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Lovable-API-Key": key,
      },
      body: JSON.stringify({
        model: "google/gemini-3.7-flash",
        messages: [{ role: "user", content: prompt + buildAgentBrandBlock({ plans: false }) }],
        response_format: { type: "json_object" },
      }),
    });
    if (!res.ok) {
      console.warn("Kayla LLM call failed:", res.status, await res.text());
      return null;
    }
    const data = await res.json();
    const raw = data?.choices?.[0]?.message?.content ?? "";
    const parsed = JSON.parse(raw);
    if (typeof parsed?.score === "number" && typeof parsed?.summary === "string") {
      return { score: Math.max(0, Math.min(100, Math.round(parsed.score))), summary: parsed.summary };
    }
    return null;
  } catch (err) {
    console.warn("Kayla LLM parse error:", err);
    return null;
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  try {
    const { submission_id, verify_key } = await req.json();
    if (!submission_id) {
      return new Response(JSON.stringify({ error: "Missing submission_id" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (typeof submission_id !== "string" || !/^[0-9a-f-]{36}$/i.test(submission_id)) {
      return new Response(JSON.stringify({ error: "Invalid submission_id" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Determine caller role BEFORE touching the submission.
    let isAdmin = false;
    const authHeader = req.headers.get("Authorization");
    if (authHeader?.startsWith("Bearer ")) {
      try {
        const { data: userData } = await supabase.auth.getUser(authHeader.slice(7));
        if (userData?.user) {
          const { data: roleRow } = await supabase
            .from("user_roles").select("role")
            .eq("user_id", userData.user.id).eq("role", "admin").maybeSingle();
          isAdmin = !!roleRow;
        }
      } catch (_) { /* not admin */ }
    }

    // Read only the fields needed to decide access; the full record is loaded after the check passes.
    const { data: gate, error: fetchErr } = await supabase
      .from("business_submissions")
      .select("id, created_at, kayla_report, verify_key_hash")
      .eq("id", submission_id)
      .maybeSingle();

    // Non-admins may only kick off the one-time check for a brand-new submission
    // (created in the last 10 minutes, never checked). Same generic reply otherwise.
    const fresh = gate &&
      Date.now() - new Date(gate.created_at).getTime() < 10 * 60 * 1000;
    // Non-admins must hold the private one-time key created with the submission.
    let sameSubmitter = false;
    if (gate?.verify_key_hash && typeof verify_key === "string" && verify_key.length >= 32 && verify_key.length <= 128) {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verify_key));
      const hex = Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, "0")).join("");
      sameSubmitter = hex === gate.verify_key_hash;
    }
    if (fetchErr || !gate || (!isAdmin && (gate.kayla_report || !fresh || !sameSubmitter))) {
      return new Response(JSON.stringify({ ok: true }), {
        status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: submission } = await supabase
      .from("business_submissions")
      .select("*")
      .eq("id", submission_id)
      .maybeSingle();
    if (!submission) {
      return new Response(JSON.stringify({ ok: true }), {
        status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // SSRF guard: refuse to fetch non-public URLs before any outbound request.
    try {
      await assertPublicUrl(submission.website);
    } catch (err: any) {
      const report = {
        checks: [{
          name: "Website is live",
          status: "fail" as const,
          detail: `Website URL rejected: ${err?.message ?? "not a public URL"}`,
        }],
        llm_summary: "Submission rejected — website URL is not a public http(s) address.",
        heuristic_score: 0,
        llm_score: null,
        verified_at: new Date().toISOString(),
      };
      await supabase
        .from("business_submissions")
        .update({ kayla_report: report, confidence_score: 0, status: "rejected" })
        .eq("id", submission_id);
      return new Response(
        JSON.stringify({ ok: false, error: "Website URL is not publicly reachable", report }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Duplicate check — has this website already been submitted or listed?
    const { data: dupes } = await supabase
      .from("business_submissions")
      .select("id")
      .neq("id", submission_id)
      .ilike("website", submission.website)
      .limit(1);

    const { data: existingBusinesses } = await supabase
      .from("businesses")
      .select("id")
      .ilike("website", submission.website)
      .limit(1);

    const isDuplicate = (dupes?.length ?? 0) > 0 || (existingBusinesses?.length ?? 0) > 0;

    // Run all checks
    const liveCheck = await checkWebsiteLive(submission.website);
    const siteText = liveCheck.status !== "fail" ? await fetchSiteText(submission.website) : "";
    const phoneCheck = checkPhoneOnSite(siteText, submission.phone);
    const locationCheck = checkCityOnSite(siteText, submission.city, submission.state);
    const blackOwnedCheck = checkBlackOwnedSignals(siteText, submission.business_name);

    const duplicateCheck: KaylaCheck = isDuplicate
      ? { name: "Duplicate check", status: "fail", detail: "This website is already submitted or listed." }
      : { name: "Duplicate check", status: "pass", detail: "No duplicate submissions or listings found." };


    // Ask Kayla LLM for overall verdict
    const kaylaVerdict = await askKaylaForVerdict(submission, siteText);

    // Compute a heuristic confidence score
    const checks = [liveCheck, phoneCheck, locationCheck, blackOwnedCheck, duplicateCheck];
    const weights: Record<string, number> = {
      "Website is live": 20,
      "Phone on website": 15,
      "Location on website": 15,
      "Black-owned signals": 25,
      "Duplicate check": 25,
    };
    let heuristicScore = 0;
    for (const c of checks) {
      const w = weights[c.name] ?? 0;
      if (c.status === "pass") heuristicScore += w;
      else if (c.status === "warn") heuristicScore += w * 0.5;
    }
    heuristicScore = Math.round(heuristicScore);

    // Blend Kayla's LLM score with the heuristic
    const finalScore = kaylaVerdict
      ? Math.round((heuristicScore + kaylaVerdict.score) / 2)
      : heuristicScore;

    const report = {
      checks,
      llm_summary: kaylaVerdict?.summary ?? "Kayla LLM verdict unavailable — see heuristic checks only.",
      heuristic_score: heuristicScore,
      llm_score: kaylaVerdict?.score ?? null,
      verified_at: new Date().toISOString(),
    };

    await supabase
      .from("business_submissions")
      .update({
        kayla_report: report,
        confidence_score: finalScore,
        status: "pending_review",
      })
      .eq("id", submission_id);

    // First automatic check only: email the owner Approve/Decline buttons that work from a phone.
    if (!isAdmin) {
      try {
        const resendKey = Deno.env.get("RESEND_API_KEY");
        if (resendKey) {
          const links = await decisionLinks(Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, "business", submission_id);
          const e = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
          await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              from: "Thomas at 1325.AI <Partner@1325.AI>",
              to: [Deno.env.get("ADMIN_EMAIL") || "Partner@1325.AI"],
              subject: `New business listing to approve: ${String(submission.business_name).replace(/[\r\n]/g, " ").slice(0, 100)}`,
              html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px"><h2>New business listing awaiting approval</h2><p><b>${e(submission.business_name)}</b><br>${e(submission.owner_name)} &middot; ${e(submission.city)}, ${e(submission.state)}<br>${e(submission.email)} &middot; ${e(submission.phone)}<br>${e(submission.website)}</p><p>Kayla's confidence score: <b>${finalScore}/100</b><br>${e(report.llm_summary)}</p>${decisionButtonsHtml(links, "Approve listing", "Decline")}<p>Or review in the <a href="https://1325.ai/admin-dashboard">Admin Dashboard</a>.</p></div>`,
            }),
          });
        }
      } catch (err) { console.error("admin approval email failed", err); }
    }

    return new Response(
      JSON.stringify(isAdmin ? { ok: true, confidence_score: finalScore, report } : { ok: true }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err: any) {
    console.error("verify-business-submission error:", err);
    return new Response(
      JSON.stringify({ error: err?.message ?? "Internal error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
