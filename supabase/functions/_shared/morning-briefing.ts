// Kayla's morning briefing: pure rules shared by the daily email and the Admin Dashboard page.
// No AI call and no sending here — callers gather counts, this decides wording and order.
// A count of null means "could not be read" and is reported as unknown, never as zero.

export type Count = number | null;

export interface BriefingCounts {
  // Last 24 hours
  newUsers: Count;
  newBusinesses: Count;
  newBookings: Count;
  newReviews: Count;
  newContactMessages: Count;
  newClinicalRequests: Count;
  newFoundingClinics: Count;
  kaylaRuns: Count;
  kaylaFailedRuns: Count;
  // Waiting right now
  pendingClinicalAccess: Count;
  pendingOsAccess: Count;
  pendingVerifications: Count;
  pendingSubmissions: Count;
  pendingListings: Count;
  pendingContactMessages: Count;
  openContentReports: Count;
  // Prepared by the team, waiting for the owner
  pendingKaylaFixes: Count;
  pendingAgentActions: Count;
  pendingClientDrafts: Count;
  pendingProjects: Count;
  pendingModelSwitches: Count;
}

/** A scheduled job the team runs, and how long it may stay silent before the owner is told. */
export interface JobWatch { key: string; label: string; maxQuietHours: number }
export interface QuietJob { key: string; label: string; quietHours: number | null }

// Each job files a report when it finishes; the key is that report's type.
export const WATCHED_JOBS: JobWatch[] = [
  { key: "health_check", label: "the hourly system check", maxQuietHours: 3 },
  { key: "auto_discover", label: "the new-listing finder", maxQuietHours: 26 },
  { key: "verify_and_promote", label: "the new-listing verifier", maxQuietHours: 3 },
  { key: "audit_only", label: "the daily listing-quality check", maxQuietHours: 30 },
  { key: "model_check", label: "the quarterly new-model check", maxQuietHours: 100 * 24 },
];

/**
 * Jobs that have been silent for longer than allowed. `lastSeen[key]` is the time of the
 * newest report, null when the job has never reported, and undefined when it could not be read
 * (those are returned in `unknown`, never treated as running or as stopped).
 */
export function findQuietJobs(
  lastSeen: Record<string, string | null | undefined>,
  now: Date = new Date(),
  watched: JobWatch[] = WATCHED_JOBS,
): { quiet: QuietJob[]; unknown: string[] } {
  const quiet: QuietJob[] = [];
  const unknown: string[] = [];
  for (const job of watched) {
    const seen = lastSeen[job.key];
    if (seen === undefined) { unknown.push(job.label); continue; }
    if (seen === null) { quiet.push({ key: job.key, label: job.label, quietHours: null }); continue; }
    const t = Date.parse(seen);
    if (!Number.isFinite(t)) { unknown.push(job.label); continue; }
    const hours = Math.floor((now.getTime() - t) / 3_600_000);
    if (hours > job.maxQuietHours) quiet.push({ key: job.key, label: job.label, quietHours: hours });
  }
  return { quiet, unknown };
}

const quietFor = (h: number | null) =>
  h === null ? "no report on record" : h < 48 ? `${h} hours` : `${Math.floor(h / 24)} days`;

export interface BriefingLine { label: string; value: number }
export interface BriefingItem { key: string; title: string; detail: string; href: string; priority: number }

export interface MorningBriefing {
  version: 1;
  generatedAt: string;
  dateLabel: string;
  happened: BriefingLine[];
  attention: BriefingItem[];      // every waiting item, highest priority first
  topThree: BriefingItem[];       // the first three of `attention`
  prepared: BriefingItem[];
  unknown: string[];              // things that could not be checked this run
  /** Second-pass quality check, added by the caller before sending. */
  review?: { status: "checked" | "needs_eyes"; issues: { rule: string; message: string; fixed: boolean }[]; rulesRun: number };
  /** Today's meetings from the owner's connected calendar: a count and the first start only. */
  calendar?: { count: number; firstStart: string | null };
  /** Whether the short phone alert went out with this briefing. */
  phoneAlert?: "sent" | "failed" | "not_connected";
}

export const SITE = "https://1325.ai";
export const COMPANY_FOOTER =
  "1325.AI · 1000 E. 111th St., Suite 1100, Chicago, Illinois 60628 · 1-312-900-6004";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const HAPPENED: Array<[keyof BriefingCounts, string]> = [
  ["newUsers", "New people signed up"],
  ["newBusinesses", "New business listings"],
  ["newBookings", "New bookings"],
  ["newReviews", "New reviews"],
  ["newContactMessages", "New messages to 1325.AI"],
  ["newClinicalRequests", "New 1325 Clinical access requests"],
  ["newFoundingClinics", "New Founding Clinic sign-ups"],
  ["kaylaRuns", "Scheduled jobs run by the Agentic AI Employees"],
];

interface Rule {
  key: keyof BriefingCounts;
  priority: number;
  href: string;
  title: (n: number) => string;
  detail: string;
  unknownLabel: string;
}

// Order of importance: people waiting on a time-limited decision first, then
// trust checks, then messages, then housekeeping.
const ATTENTION: Rule[] = [
  { key: "pendingClinicalAccess", priority: 100, href: "/admin-dashboard?tab=clinical-access",
    title: (n) => `${plural(n, "person is", "people are")} waiting for 1325 Clinical access`,
    detail: "Approve or decline each request. Names stay inside the dashboard.",
    unknownLabel: "1325 Clinical access requests" },
  { key: "pendingOsAccess", priority: 90, href: "/admin-dashboard?tab=os-access",
    title: (n) => `${plural(n, "1325 OS walkthrough request", "1325 OS walkthrough requests")} waiting`,
    detail: "Approve or decline the walkthrough request.",
    unknownLabel: "1325 OS walkthrough requests" },
  { key: "pendingVerifications", priority: 80, href: "/admin-dashboard?tab=verifications",
    title: (n) => `${plural(n, "business verification", "business verifications")} to review`,
    detail: "Check the paperwork and approve or reject.",
    unknownLabel: "business verifications" },
  { key: "pendingSubmissions", priority: 75, href: "/admin/submissions",
    title: (n) => `${plural(n, "business submission", "business submissions")} to review`,
    detail: "New businesses asking to be added to the directory.",
    unknownLabel: "business submissions" },
  { key: "pendingListings", priority: 70, href: "/admin-dashboard?tab=listing-queue",
    title: (n) => `${plural(n, "listing", "listings")} waiting for approval`,
    detail: "Listings are hidden from the directory until approved.",
    unknownLabel: "listings waiting for approval" },
  { key: "pendingContactMessages", priority: 60, href: "/admin-dashboard?tab=client-drafts",
    title: (n) => `${plural(n, "message", "messages")} to 1325.AI not answered yet`,
    detail: "Sent through the website contact form. Read each one beside its prepared reply.",
    unknownLabel: "unanswered messages" },
  { key: "openContentReports", priority: 55, href: "/admin-dashboard?tab=moderation",
    title: (n) => `${plural(n, "content report", "content reports")} open`,
    detail: "Something on the site was flagged by a visitor.",
    unknownLabel: "content reports" },
  { key: "kaylaFailedRuns", priority: 50, href: "/admin-dashboard?tab=system-health",
    title: (n) => `${plural(n, "task", "tasks")} by the Agentic AI Employees did not finish in the last 24 hours`,
    detail: "Worth a look if this number keeps rising.",
    unknownLabel: "unfinished Agentic AI Employee tasks" },
];

const PREPARED: Rule[] = [
  { key: "pendingClientDrafts", priority: 30, href: "/admin-dashboard?tab=client-drafts",
    title: (n) => `${plural(n, "client draft is", "client drafts are")} ready for your approval`,
    detail: "Welcome notes and next-step checklists. Nothing is sent until you approve.",
    unknownLabel: "client drafts" },
  { key: "pendingProjects", priority: 25, href: "/admin-dashboard?tab=projects",
    title: (n) => `${plural(n, "team project is", "team projects are")} finished and ready for your review`,
    detail: "Larger jobs the team did in steps. Nothing is sent or used until you decide.",
    unknownLabel: "finished team projects" },
  { key: "pendingModelSwitches", priority: 22, href: "/admin-dashboard?tab=model-check",
    title: (n) => `${plural(n, "newer AI model", "newer AI models")} passed Kayla's test and can replace the one in use`,
    detail: "Tested on the same questions as the model in use. Nothing changes until you choose.",
    unknownLabel: "new-model test results" },
  { key: "pendingKaylaFixes", priority: 20, href: "/admin/kayla-scoreboard",
    title: (n) => `${plural(n, "improvement", "improvements")} to Kayla's answers waiting for your approval`,
    detail: "Proposed after scoreboard tests. Nothing changes until you approve.",
    unknownLabel: "Kayla's proposed improvements" },
  { key: "pendingAgentActions", priority: 10, href: "/admin-dashboard?tab=ai",
    title: (n) => `${plural(n, "prepared action", "prepared actions")} waiting for your approval`,
    detail: "Drafted by the team for a business. Nothing runs until you approve.",
    unknownLabel: "prepared actions" },
];

function applyRules(rules: Rule[], counts: BriefingCounts, unknown: string[]): BriefingItem[] {
  const out: BriefingItem[] = [];
  for (const r of rules) {
    const n = counts[r.key];
    if (n === null || n === undefined || !Number.isFinite(n)) { unknown.push(r.unknownLabel); continue; }
    if (n <= 0) continue;
    out.push({ key: r.key, title: r.title(n), detail: r.detail, href: r.href, priority: r.priority });
  }
  return out.sort((a, b) => b.priority - a.priority);
}

export function buildBriefing(
  counts: BriefingCounts,
  now: Date = new Date(),
  jobs: { quiet: QuietJob[]; unknown: string[] } = { quiet: [], unknown: [] },
): MorningBriefing {
  const unknown: string[] = [];
  const happened: BriefingLine[] = [];
  for (const [key, label] of HAPPENED) {
    const n = counts[key];
    if (n === null || n === undefined || !Number.isFinite(n)) unknown.push(label.toLowerCase());
    else happened.push({ label, value: n });
  }
  const attention = applyRules(ATTENTION, counts, unknown);
  if (jobs.quiet.length > 0) {
    const n = jobs.quiet.length;
    attention.push({
      key: "quietJobs",
      priority: 52,
      href: "/admin-dashboard?tab=system-health",
      title: `${plural(n, "scheduled job", "scheduled jobs")} of the Agentic AI Employees ${n === 1 ? "has" : "have"} gone quiet`,
      detail: `No report from ${jobs.quiet.map((q) => `${q.label} (${quietFor(q.quietHours)})`).join(", ")}. ${n === 1 ? "It" : "They"} may have stopped.`,
    });
    attention.sort((a, b) => b.priority - a.priority);
  }
  for (const label of jobs.unknown) unknown.push(`whether ${label} is running`);
  const prepared = applyRules(PREPARED, counts, unknown);
  return {
    version: 1,
    generatedAt: now.toISOString(),
    dateLabel: chicagoDateLabel(now),
    happened,
    attention,
    topThree: attention.slice(0, 3),
    prepared,
    unknown,
  };
}

/** Calendar date in Chicago (YYYY-MM-DD), so the 6 AM briefing is filed under the right day. */
export function chicagoDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function chicagoDateLabel(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(now);
}

const esc = (v: unknown) => String(v ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function briefingSubject(b: MorningBriefing): string {
  const n = b.attention.length;
  const lead = n === 0 ? "nothing waiting on you" : `${plural(n, "item needs", "items need")} you`;
  return `Kayla's Morning Briefing — ${lead} — ${b.dateLabel}`;
}

function calendarSentence(c: { count: number; firstStart: string | null }): string {
  if (c.count === 0) return "On your calendar today: no meetings.";
  const n = plural(c.count, "meeting", "meetings");
  return c.firstStart ? `On your calendar today: ${n}; the first starts at ${c.firstStart} Chicago time.` : `On your calendar today: ${n}.`;
}

function reviewLine(b: MorningBriefing): string {
  const r = b.review!;
  const open = r.issues.filter((i) => !i.fixed);
  return open.length === 0
    ? `Quality check: passed (${r.rulesRun} rules checked before sending).`
    : `Quality check: needs your eyes — ${open.map((i) => i.message).join(" ")}`;
}

export function renderBriefingText(b: MorningBriefing): string {
  const lines: string[] = [`KAYLA'S MORNING BRIEFING`, b.dateLabel, ""];
  if (b.calendar) lines.push(calendarSentence(b.calendar), "");
  lines.push("WHAT NEEDS YOU TODAY");
  if (b.attention.length === 0) lines.push("Nothing is waiting on you this morning.");
  b.topThree.forEach((i, idx) => lines.push(`${idx + 1}. ${i.title}`, `   ${i.detail}`, `   ${SITE}${i.href}`));
  const rest = b.attention.slice(3);
  if (rest.length) { lines.push("", "Also waiting:"); rest.forEach((i) => lines.push(`- ${i.title} — ${SITE}${i.href}`)); }
  lines.push("", "WHAT THE TEAM PREPARED");
  if (b.prepared.length === 0) lines.push("No drafts are waiting for your approval.");
  b.prepared.forEach((i) => lines.push(`- ${i.title}`, `  ${i.detail}`, `  ${SITE}${i.href}`));
  lines.push("", "WHAT HAPPENED IN THE LAST 24 HOURS");
  b.happened.forEach((h) => lines.push(`- ${h.label}: ${h.value}`));
  if (b.unknown.length) lines.push("", `Could not check this morning: ${b.unknown.join("; ")}. These are unknown, not zero.`);
  if (b.review) lines.push("", reviewLine(b));
  lines.push("", "Nothing in this briefing was sent, approved, charged or deleted on your behalf.", "", COMPANY_FOOTER);
  return lines.join("\n");
}

export function renderBriefingHtml(b: MorningBriefing): string {
  const h2 = (t: string) => `<h2 style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#003366;margin:28px 0 10px;border-bottom:2px solid #FFB300;padding-bottom:6px">${esc(t)}</h2>`;
  const card = (i: BriefingItem, n?: number) => `<table role="presentation" width="100%" style="border:1px solid #e3e8ef;border-radius:8px;margin:0 0 10px"><tr><td style="padding:14px 16px">
    <div style="font-size:16px;font-weight:600;color:#0b1f33">${n ? `${n}. ` : ""}${esc(i.title)}</div>
    <div style="font-size:14px;color:#4a5a6a;margin:4px 0 10px">${esc(i.detail)}</div>
    <a href="${esc(SITE + i.href)}" style="display:inline-block;background:#003366;color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;padding:8px 14px;border-radius:6px">Open</a>
  </td></tr></table>`;
  const rest = b.attention.slice(3);
  return `<!doctype html><html lang="en"><body style="margin:0;background:#f5f7fa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;color:#0b1f33">
<div style="max-width:640px;margin:0 auto;padding:24px">
  <div style="background:#003366;border-radius:10px 10px 0 0;padding:22px 24px">
    <div style="color:#FFB300;font-size:12px;letter-spacing:.12em;text-transform:uppercase;font-weight:700">1325.AI</div>
    <div style="color:#ffffff;font-size:24px;font-weight:700;margin-top:4px">Kayla's Morning Briefing</div>
    <div style="color:#c9d6e4;font-size:14px;margin-top:4px">${esc(b.dateLabel)}</div>
  </div>
  <div style="background:#ffffff;border-radius:0 0 10px 10px;padding:4px 24px 24px">
    ${b.calendar ? `<p style="font-size:14px;color:#0b1f33;background:#eef3f8;border-radius:6px;padding:10px 12px;margin:18px 0 0">${esc(calendarSentence(b.calendar))}</p>` : ""}
    ${h2("What needs you today")}
    ${b.attention.length === 0 ? `<p style="font-size:15px;color:#4a5a6a">Nothing is waiting on you this morning.</p>` : b.topThree.map((i, idx) => card(i, idx + 1)).join("")}
    ${rest.length ? `<p style="font-size:13px;color:#4a5a6a;margin:12px 0 4px"><strong>Also waiting</strong></p><ul style="font-size:14px;color:#0b1f33;padding-left:18px;margin:0">${rest.map((i) => `<li style="margin:4px 0"><a href="${esc(SITE + i.href)}" style="color:#003366">${esc(i.title)}</a></li>`).join("")}</ul>` : ""}
    ${h2("What the team prepared")}
    ${b.prepared.length === 0 ? `<p style="font-size:15px;color:#4a5a6a">No drafts are waiting for your approval.</p>` : b.prepared.map((i) => card(i)).join("")}
    ${h2("What happened in the last 24 hours")}
    <table role="presentation" width="100%" style="border-collapse:collapse;font-size:14px">${b.happened.map((h) => `<tr><td style="padding:7px 0;border-bottom:1px solid #eef1f5">${esc(h.label)}</td><td style="padding:7px 0;border-bottom:1px solid #eef1f5;text-align:right;font-weight:700;color:#003366">${h.value.toLocaleString("en-US")}</td></tr>`).join("")}</table>
    ${b.unknown.length ? `<p style="font-size:13px;color:#8a5a00;background:#fff6dd;border-radius:6px;padding:10px 12px;margin-top:16px"><strong>Could not check this morning:</strong> ${esc(b.unknown.join("; "))}. These are unknown, not zero.</p>` : ""}
    ${b.review ? `<p style="font-size:12px;margin-top:22px;color:${b.review.status === "checked" ? "#1f6b3a" : "#8a5a00"}"><strong>${esc(reviewLine(b))}</strong></p>` : ""}
    <p style="font-size:12px;color:#6b7a89;margin-top:8px">Nothing in this briefing was sent, approved, charged or deleted on your behalf. Prepared by Kayla and the 42 Agentic AI Employees.</p>
  </div>
  <p style="font-size:11px;color:#8a97a5;text-align:center;margin-top:16px">${esc(COMPANY_FOOTER)}</p>
</div></body></html>`;
}
