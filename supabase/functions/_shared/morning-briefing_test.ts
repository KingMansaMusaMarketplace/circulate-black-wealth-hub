import { assertEquals, assert } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { findQuietJobs, buildBriefing, renderBriefingHtml, renderBriefingText, briefingSubject, chicagoDate, type BriefingCounts } from "./morning-briefing.ts";

const zero: BriefingCounts = {
  newUsers: 0, newBusinesses: 0, newBookings: 0, newReviews: 0, newContactMessages: 0, newClinicalRequests: 0,
  newFoundingClinics: 0, kaylaRuns: 0, kaylaFailedRuns: 0, pendingClinicalAccess: 0, pendingOsAccess: 0,
  pendingVerifications: 0, pendingSubmissions: 0, pendingListings: 0, pendingContactMessages: 0,
  openContentReports: 0, pendingKaylaFixes: 0, pendingAgentActions: 0, pendingClientDrafts: 0, pendingProjects: 0, pendingModelSwitches: 0,
};

Deno.test("top three are the highest-priority waiting items, clinical access first", () => {
  const b = buildBriefing({ ...zero, openContentReports: 2, pendingContactMessages: 4, pendingClinicalAccess: 1, pendingVerifications: 3, pendingListings: 5 });
  assertEquals(b.attention.length, 5);
  assertEquals(b.topThree.map((i) => i.key), ["pendingClinicalAccess", "pendingVerifications", "pendingListings"]);
});

Deno.test("a count that could not be read is reported as unknown, never as zero or as waiting", () => {
  const b = buildBriefing({ ...zero, pendingClinicalAccess: null, newUsers: null });
  assertEquals(b.attention.length, 0);
  assert(b.unknown.includes("1325 Clinical access requests"));
  assert(!b.happened.some((h) => h.label === "New people signed up"));
  assert(renderBriefingText(b).includes("unknown, not zero"));
});

Deno.test("drafts waiting for approval appear under prepared, not under attention", () => {
  const b = buildBriefing({ ...zero, pendingKaylaFixes: 2, pendingClientDrafts: 1, pendingProjects: 1 });
  assertEquals(b.attention.length, 0);
  assertEquals(b.prepared.map((i) => i.key), ["pendingClientDrafts", "pendingProjects", "pendingKaylaFixes"]);
  assert(briefingSubject(b).includes("nothing waiting on you"));
});

Deno.test("email carries only counts and escapes text", () => {
  const b = buildBriefing({ ...zero, pendingClinicalAccess: 2 });
  const html = renderBriefingHtml(b);
  assert(html.includes("2 people are waiting for 1325 Clinical access"));
  assert(html.includes("https://1325.ai/admin-dashboard?tab=clinical-access"));
  assert(html.includes("1-312-900-6004"));
  assert(!/contact@|business@|support@/i.test(html));
});

Deno.test("briefing is filed under the Chicago calendar day", () => {
  assertEquals(chicagoDate(new Date("2026-12-09T03:00:00Z")), "2026-12-08");
  assertEquals(chicagoDate(new Date("2026-12-09T12:00:00Z")), "2026-12-09");
});

Deno.test("a job silent past its limit is flagged; a recent, unread or never-seen job is handled honestly", () => {
  const now = new Date("2026-12-09T12:00:00Z");
  const jobs = findQuietJobs({
    health_check: "2026-12-09T11:00:00Z",        // 1 hour ago: fine
    auto_discover: "2026-11-10T12:00:00Z",       // 29 days ago: quiet
    verify_and_promote: null,                     // never reported: quiet
    // audit_only missing: could not be read
    model_check: "2026-10-01T13:00:00Z",          // 69 days ago: fine for a job that runs four times a year
  }, now);
  assertEquals(jobs.quiet.map((q) => q.key), ["auto_discover", "verify_and_promote"]);
  assertEquals(jobs.quiet[0].quietHours, 29 * 24);
  assertEquals(jobs.unknown, ["the daily listing-quality check"]);

  const b = buildBriefing({ ...zero, pendingClinicalAccess: 1, kaylaFailedRuns: 2 }, now, jobs);
  assertEquals(b.attention.map((i) => i.key), ["pendingClinicalAccess", "quietJobs", "kaylaFailedRuns"]);
  const item = b.attention[1];
  assert(item.title.startsWith("2 scheduled jobs of the Agentic AI Employees have gone quiet"));
  assert(item.detail.includes("the new-listing finder (29 days)"));
  assert(item.detail.includes("no report on record"));
  assert(b.unknown.includes("whether the daily listing-quality check is running"));
});

Deno.test("no quiet-job item when every watched job reported in time", () => {
  const now = new Date("2026-12-09T12:00:00Z");
  const recent = "2026-12-09T11:30:00Z";
  const jobs = findQuietJobs({ health_check: recent, auto_discover: recent, verify_and_promote: recent, audit_only: recent, model_check: "2026-08-31T12:00:00Z" }, now);
  assertEquals(jobs, { quiet: [], unknown: [] });
  assertEquals(buildBriefing(zero, now, jobs).attention.length, 0);
});
