import { assertEquals, assert } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { buildBriefing, renderBriefingHtml, renderBriefingText, briefingSubject, chicagoDate, type BriefingCounts } from "./morning-briefing.ts";

const zero: BriefingCounts = {
  newUsers: 0, newBusinesses: 0, newBookings: 0, newReviews: 0, newContactMessages: 0, newClinicalRequests: 0,
  newFoundingClinics: 0, kaylaRuns: 0, kaylaFailedRuns: 0, pendingClinicalAccess: 0, pendingOsAccess: 0,
  pendingVerifications: 0, pendingSubmissions: 0, pendingListings: 0, pendingContactMessages: 0,
  openContentReports: 0, pendingKaylaFixes: 0, pendingAgentActions: 0, pendingClientDrafts: 0,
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
  const b = buildBriefing({ ...zero, pendingKaylaFixes: 2, pendingClientDrafts: 1 });
  assertEquals(b.attention.length, 0);
  assertEquals(b.prepared.map((i) => i.key), ["pendingClientDrafts", "pendingKaylaFixes"]);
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
