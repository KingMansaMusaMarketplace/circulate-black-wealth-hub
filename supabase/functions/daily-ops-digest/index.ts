import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { alertText, meetingsToday, sendPhoneAlert } from "../_shared/owner-connections.ts";
import { Resend } from "https://esm.sh/resend@2.0.0";
import { requireAdminOrCron, authErrorResponse } from "../_shared/auth-guard.ts";
import {
  buildBriefing, briefingSubject, chicagoDate, findQuietJobs, renderBriefingHtml, renderBriefingText,
  WATCHED_JOBS, type BriefingCounts,
} from "../_shared/morning-briefing.ts";
import { reviewBriefingNumbers, reviewText } from "../_shared/kayla-reviewer.ts";
import { refreshDraftOutcomes } from "../_shared/agent-outcomes.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-csrf-token, x-cron-secret",
};

const DIGEST_RECIPIENT = Deno.env.get("DIGEST_EMAIL") || "Partner@1325.AI";
const FROM_ADDRESS = "Kayla at 1325.AI <noreply@1325.ai>";

type Count = number | null;

// One count; a failed read is null ("unknown"), never zero.
async function countRows(build: () => any, label: string): Promise<Count> {
  try {
    const { count, error } = await build();
    if (error) { console.warn(`briefing count failed: ${label}`); return null; }
    return count ?? 0;
  } catch (_e) {
    console.warn(`briefing count failed: ${label}`);
    return null;
  }
}

async function gatherCounts(supabase: any): Promise<BriefingCounts> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const head = { count: "exact", head: true } as const;
  const t = (name: string) => supabase.from(name).select("id", head);
  const jobs: Record<keyof BriefingCounts, () => any> = {
    newUsers: () => t("profiles").gte("created_at", since),
    newBusinesses: () => t("businesses").gte("created_at", since),
    newBookings: () => t("bookings").gte("created_at", since),
    newReviews: () => t("reviews").gte("created_at", since),
    newContactMessages: () => t("contact_submissions").gte("created_at", since),
    newClinicalRequests: () => t("hc_access_requests").gte("created_at", since),
    newFoundingClinics: () => t("hc_founding_clinics").gte("created_at", since),
    // Every scheduled job files a report when it finishes; the run log only covers one of them.
    kaylaRuns: () => t("kayla_agent_reports").gte("created_at", since),
    kaylaFailedRuns: () => t("kayla_run_log").gte("created_at", since).in("run_status", ["failed", "error"]),
    pendingClinicalAccess: () => t("hc_access_requests").eq("status", "pending"),
    pendingOsAccess: () => t("os_access_requests").eq("status", "pending"),
    pendingVerifications: () => t("business_verifications").eq("verification_status", "pending"),
    pendingSubmissions: () => t("business_submissions").in("status", ["pending_verification", "pending_review"]),
    pendingListings: () => t("businesses").in("listing_status", ["pending", "pending_review"]),
    pendingContactMessages: () => t("contact_submissions").eq("status", "pending"),
    openContentReports: () => t("content_reports").eq("status", "pending"),
    pendingKaylaFixes: () => t("kayla_improvement_proposals").eq("status", "pending"),
    pendingAgentActions: () => t("ai_agent_actions").eq("status", "pending").eq("requires_approval", true),
    pendingClientDrafts: () => t("kayla_client_drafts").in("status", ["ready", "needs_eyes", "not_prepared"]),
    pendingProjects: () => t("kayla_projects").in("status", ["ready", "needs_eyes"]),
    pendingModelSwitches: () => t("kayla_model_trials").eq("status", "finished").is("decision", null).eq("summary->>offer", "true"),
  };
  const keys = Object.keys(jobs) as Array<keyof BriefingCounts>;
  const values = await Promise.all(keys.map((k) => countRows(jobs[k], k)));
  return Object.fromEntries(keys.map((k, i) => [k, values[i]])) as unknown as BriefingCounts;
}

// Newest report per watched job: a time, null (never reported) or undefined (could not be read).
async function gatherLastReports(supabase: any): Promise<Record<string, string | null | undefined>> {
  const entries = await Promise.all(WATCHED_JOBS.map(async (job) => {
    try {
      const { data, error } = await supabase
        .from("kayla_agent_reports")
        .select("created_at")
        .eq("report_type", job.key)
        .order("created_at", { ascending: false })
        .limit(1);
      if (error) { console.warn(`briefing job check failed: ${job.key}`); return [job.key, undefined] as const; }
      return [job.key, data?.[0]?.created_at ?? null] as const;
    } catch (_e) {
      console.warn(`briefing job check failed: ${job.key}`);
      return [job.key, undefined] as const;
    }
  }));
  return Object.fromEntries(entries);
}

async function fetchSentry() {
  const token = Deno.env.get("SENTRY_AUTH_TOKEN");
  const org = Deno.env.get("SENTRY_ORG_SLUG");
  const project = Deno.env.get("SENTRY_PROJECT_SLUG");
  if (!token || !org || !project) {
    return { enabled: false, note: "Add SENTRY_AUTH_TOKEN, SENTRY_ORG_SLUG, SENTRY_PROJECT_SLUG to enable." };
  }
  try {
    const url = `https://sentry.io/api/0/projects/${org}/${project}/issues/?statsPeriod=24h&sort=freq&limit=5`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return { enabled: true, error: `Sentry ${res.status}` };
    const data = await res.json();
    return {
      enabled: true,
      top_issues: (data || []).slice(0, 5).map((i: any) => ({
        title: i.title,
        count: i.count,
        users: i.userCount,
        permalink: i.permalink,
        level: i.level,
      })),
    };
  } catch (e) {
    return { enabled: true, error: (e as Error).message };
  }
}

async function fetchPostHog() {
  const key = Deno.env.get("POSTHOG_PERSONAL_API_KEY");
  const projectId = Deno.env.get("POSTHOG_PROJECT_ID");
  const host = Deno.env.get("POSTHOG_HOST") || "https://us.posthog.com";
  if (!key || !projectId) {
    return { enabled: false, note: "Add POSTHOG_PERSONAL_API_KEY and POSTHOG_PROJECT_ID to enable." };
  }
  try {
    const q = {
      query: {
        kind: "HogQLQuery",
        query: "SELECT event, count() AS c FROM events WHERE timestamp > now() - INTERVAL 1 DAY GROUP BY event ORDER BY c DESC LIMIT 10",
      },
    };
    const res = await fetch(`${host}/api/projects/${projectId}/query/`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(q),
    });
    if (!res.ok) return { enabled: true, error: `PostHog ${res.status}` };
    const data = await res.json();
    return {
      enabled: true,
      top_events: (data.results || []).map((r: any) => ({ event: r[0], count: r[1] })),
    };
  } catch (e) {
    return { enabled: true, error: (e as Error).message };
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const authResult = await requireAdminOrCron(req, corsHeaders);
  if (!authResult.authenticated) return authErrorResponse(authResult, corsHeaders);


  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  try {
    // { send: false } lets an administrator refresh the dashboard page without emailing.
    // { force: true } re-sends even if today's briefing already went out.
    // { alertOnly: true } sends just the short phone alert, when the owner asks for it from the page.
    let opts: { send?: boolean; force?: boolean; alertOnly?: boolean } = {};
    try { opts = (await req.json()) ?? {}; } catch (_e) { opts = {}; }
    const alertOnly = opts.alertOnly === true;
    const wantSend = opts.send !== false && !alertOnly;

    const today = chicagoDate();
    const now = new Date();
    const [counts, lastReports, sentry, posthog, calendar] = await Promise.all([
      gatherCounts(supabase),
      gatherLastReports(supabase),
      fetchSentry(),
      fetchPostHog(),
      meetingsToday(now),
    ]);
    const briefing = buildBriefing(counts, now, findQuietJobs(lastReports, now));
    // Connected calendar: a count and the first start. Not connected = left out; unreadable = said so.
    if (calendar) briefing.calendar = calendar;
    else if (calendar === undefined) briefing.unknown.push("today's calendar");
    // Second pass: check the numbers hold together and the wording follows the owner's rules.
    const wording = reviewText(renderBriefingText(briefing), "internal");
    const reviewIssues = [...reviewBriefingNumbers(briefing), ...wording.issues];
    briefing.review = {
      status: reviewIssues.some((i) => !i.fixed) ? "needs_eyes" : "checked",
      issues: reviewIssues,
      rulesRun: wording.rulesRun + 3,
    };

    const { data: existing } = await supabase
      .from("daily_ops_digests")
      .select("id, email_status, briefing")
      .eq("digest_date", today)
      .maybeSingle();
    const alreadySent = existing?.email_status === "sent";

    let emailStatus: string = existing?.email_status ?? "not_sent";
    let emailError: string | null = null;
    if (wantSend && (!alreadySent || opts.force === true)) {
      const resendKey = Deno.env.get("RESEND_API_KEY");
      if (!resendKey) {
        emailStatus = "failed";
        emailError = "Email service is not configured";
      } else {
        try {
          const resend = new Resend(resendKey);
          const { data, error } = await resend.emails.send({
            from: FROM_ADDRESS,
            to: [DIGEST_RECIPIENT],
            subject: briefingSubject(briefing),
            html: renderBriefingHtml(briefing),
            text: renderBriefingText(briefing),
          });
          // Only a provider message ID counts as sent.
          emailStatus = !error && data?.id ? "sent" : "failed";
          if (emailStatus === "failed") emailError = error ? JSON.stringify(error) : "No message ID returned";
        } catch (e) {
          emailStatus = "failed";
          emailError = (e as Error).message;
        }
      }
    }

    // One short phone alert a day: with the morning email, or when the owner asks for it.
    const sentNow = wantSend && emailStatus === "sent" && (!alreadySent || opts.force === true);
    if (sentNow || alertOnly) briefing.phoneAlert = await sendPhoneAlert(alertText(briefing));
    else if ((existing as any)?.briefing?.phoneAlert) briefing.phoneAlert = (existing as any).briefing.phoneAlert;

    const row = {
      digest_date: today,
      metrics: counts,
      briefing,
      sentry_summary: sentry,
      posthog_summary: posthog,
      email_sent_to: DIGEST_RECIPIENT,
      email_status: emailStatus,
    };
    const { error: saveError } = await supabase
      .from("daily_ops_digests")
      .upsert(row, { onConflict: "digest_date" });
    if (saveError) console.error("daily-ops-digest save failed:", saveError.message);

    // Same daily run: settle the results of work the owner already sent (no second schedule).
    const outcomes = wantSend ? await refreshDraftOutcomes(supabase, now) : { checked: 0, settled: 0 };

    return new Response(
      JSON.stringify({ ok: true, date: today, briefing, emailStatus, emailError, saved: !saveError, outcomes, phoneAlert: briefing.phoneAlert ?? null }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (e) {
    console.error("daily-ops-digest error:", e);
    return new Response(JSON.stringify({ error: (e as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
