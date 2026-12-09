import { assertEquals, assert } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { alertText, calendarLine, chicagoDayBounds, replyQuery, summariseMeetings } from "./owner-connections.ts";
import { buildBriefing, type BriefingCounts } from "./morning-briefing.ts";

Deno.test("the inbox lookup asks only for the arrival time of mail from one address", () => {
  const q = replyQuery(" Dr.Lee@Clinic.org ", "2026-12-01T12:00:00Z")!;
  assertEquals(q["$select"], "receivedDateTime");
  assertEquals(q["$top"], "1");
  assert(q["$filter"].includes("from/emailAddress/address eq 'dr.lee@clinic.org'"));
  assert(q["$filter"].includes("receivedDateTime ge 2026-12-01T12:00:00.000Z"));
});

Deno.test("an address that could change the lookup, or a bad date, is refused", () => {
  assertEquals(replyQuery("a'b@x.com", "2026-12-01T12:00:00Z"), null);
  assertEquals(replyQuery("x@y.com' or 1 eq 1", "2026-12-01T12:00:00Z"), null);
  assertEquals(replyQuery("not an email", "2026-12-01T12:00:00Z"), null);
  assertEquals(replyQuery(null, "2026-12-01T12:00:00Z"), null);
  assertEquals(replyQuery("a@b.com", "yesterday"), null);
});

Deno.test("today's meetings are counted without cancelled ones, and the first timed start is reported", () => {
  const c = summariseMeetings([
    { start: { dateTime: "2026-12-09T13:30:00.0000000" } },
    { start: { dateTime: "2026-12-09T09:00:00.0000000" } },
    { start: { dateTime: "2026-12-09T08:00:00.0000000" }, isCancelled: true },
    { start: { dateTime: "2026-12-09T00:00:00.0000000" }, isAllDay: true },
  ]);
  assertEquals(c, { count: 3, firstStart: "9:00 AM" });
  assertEquals(calendarLine(c), "On your calendar today: 3 meetings; the first starts at 9:00 AM Chicago time.");
  assertEquals(calendarLine(summariseMeetings([])), "On your calendar today: no meetings.");
  assertEquals(summariseMeetings([{ start: { dateTime: "2026-12-09T12:05:00" } }]).firstStart, "12:05 PM");
});

Deno.test("the calendar day follows Chicago time in winter and summer", () => {
  assertEquals(chicagoDayBounds(new Date("2026-12-09T12:00:00Z")), { start: "2026-12-09T00:00:00-06:00", end: "2026-12-10T00:00:00-06:00" });
  assertEquals(chicagoDayBounds(new Date("2026-07-01T03:00:00Z")), { start: "2026-06-30T00:00:00-05:00", end: "2026-07-01T00:00:00-05:00" });
});

const zero = Object.fromEntries([
  "newUsers", "newBusinesses", "newBookings", "newReviews", "newContactMessages", "newClinicalRequests", "newFoundingClinics",
  "kaylaRuns", "kaylaFailedRuns", "pendingClinicalAccess", "pendingOsAccess", "pendingVerifications", "pendingSubmissions",
  "pendingListings", "pendingContactMessages", "openContentReports", "pendingKaylaFixes", "pendingAgentActions",
  "pendingClientDrafts", "pendingProjects", "pendingModelSwitches",
].map((k) => [k, 0])) as unknown as BriefingCounts;

Deno.test("the phone alert carries the top three as counts only, and says so when nothing is waiting", () => {
  const b = buildBriefing({ ...zero, pendingClinicalAccess: 2, pendingOsAccess: 1, pendingVerifications: 1, pendingContactMessages: 4, pendingClientDrafts: 1 });
  b.calendar = { count: 1, firstStart: "10:00 AM" };
  const text = alertText(b);
  assert(text.includes("1. 2 people are waiting for 1325 Clinical access"));
  assert(text.includes("3. 1 business verification to review"));
  assert(!text.includes("4."));
  assert(text.includes("…and 1 more."));
  assert(text.includes("On your calendar today: 1 meeting; the first starts at 10:00 AM Chicago time."));
  assert(text.includes("https://1325.ai/admin-dashboard?tab=briefing"));
  assert(alertText(buildBriefing(zero)).includes("Nothing is waiting on you this morning."));
});
