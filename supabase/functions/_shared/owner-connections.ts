// The owner's own connected services, used only for the owner:
//  - Outlook inbox: was there ANY message from one known address after a date? Only the
//    arrival time is requested. Subjects and message words are never read, and nothing is
//    sent, moved or deleted from here.
//  - Outlook calendar: how many meetings today and when the first starts. Titles and
//    attendees are never requested.
//  - Slack: one short alert a day with the briefing's top three (counts only).
// Every reader returns `null` when the service is not connected and `undefined` when it
// could not be read, so "not connected", "unknown" and "nothing found" never get mixed up.

import type { MorningBriefing } from "./morning-briefing.ts";

const GATEWAY = "https://connector-gateway.lovable.dev";
const EMAIL = /^[^\s@'"<>\\]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

// ---- Inbox ------------------------------------------------------------------------------------

/** The lookup for "any mail from this address since then". Null when the address or date is unusable. */
export function replyQuery(email: string | null | undefined, sinceIso: string): Record<string, string> | null {
  const address = String(email ?? "").trim().toLowerCase();
  const since = Date.parse(sinceIso);
  if (!EMAIL.test(address) || !Number.isFinite(since)) return null;
  return {
    "$filter": `receivedDateTime ge ${new Date(since).toISOString()} and from/emailAddress/address eq '${address}'`,
    "$orderby": "receivedDateTime desc",
    "$top": "1",
    "$select": "receivedDateTime",
  };
}

async function outlookGet(path: string, params: Record<string, string>, headers: Record<string, string> = {}): Promise<any | null | undefined> {
  const lovable = Deno.env.get("LOVABLE_API_KEY");
  const key = Deno.env.get("MICROSOFT_OUTLOOK_API_KEY");
  if (!lovable || !key) return null; // not connected
  try {
    const res = await fetch(`${GATEWAY}/microsoft_outlook${path}?${new URLSearchParams(params)}`, {
      headers: { Authorization: `Bearer ${lovable}`, "X-Connection-Api-Key": key, ...headers },
    });
    if (!res.ok) { console.warn(`[owner-connections] outlook ${path} ${res.status}`); return undefined; }
    return await res.json();
  } catch (_e) {
    console.warn(`[owner-connections] outlook ${path} unreachable`);
    return undefined;
  }
}

/** true = a message from that address arrived; false = none; null = no inbox connected; undefined = could not be read. */
export async function repliedSince(email: string | null | undefined, sinceIso: string): Promise<boolean | null | undefined> {
  const query = replyQuery(email, sinceIso);
  if (!query) return false;
  const data = await outlookGet("/me/messages", query);
  if (data === null || data === undefined) return data;
  return Array.isArray(data.value) ? data.value.length > 0 : undefined;
}

// ---- Calendar ---------------------------------------------------------------------------------

export interface CalendarToday { count: number; firstStart: string | null }

/** Count today's meetings and find the first timed start. Cancelled meetings are left out. */
export function summariseMeetings(events: Array<{ isCancelled?: boolean; isAllDay?: boolean; start?: { dateTime?: string } }>): CalendarToday {
  const live = events.filter((e) => !e.isCancelled);
  const starts = live.filter((e) => !e.isAllDay).map((e) => String(e.start?.dateTime ?? "")).filter((s) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)).sort();
  let firstStart: string | null = null;
  if (starts.length) {
    const h = Number(starts[0].slice(11, 13)), m = starts[0].slice(14, 16);
    firstStart = `${h % 12 === 0 ? 12 : h % 12}:${m} ${h < 12 ? "AM" : "PM"}`;
  }
  return { count: live.length, firstStart };
}

/** The Chicago calendar day as two instants, e.g. 2026-12-09T00:00:00-06:00 to the next midnight. */
export function chicagoDayBounds(now: Date = new Date()): { start: string; end: string } {
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const raw = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", timeZoneName: "longOffset" }).formatToParts(now)
    .find((p) => p.type === "timeZoneName")?.value ?? "GMT-06:00";
  const offset = /GMT([+-]\d{2}:\d{2})/.exec(raw)?.[1] ?? "-06:00";
  const next = new Date(Date.parse(`${date}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return { start: `${date}T00:00:00${offset}`, end: `${next}T00:00:00${offset}` };
}

export async function meetingsToday(now: Date = new Date()): Promise<CalendarToday | null | undefined> {
  const { start, end } = chicagoDayBounds(now);
  const data = await outlookGet("/me/calendarView",
    { startDateTime: start, endDateTime: end, "$select": "start,isAllDay,isCancelled", "$top": "50" },
    { Prefer: 'outlook.timezone="America/Chicago"' });
  if (data === null || data === undefined) return data;
  return Array.isArray(data.value) ? summariseMeetings(data.value) : undefined;
}

export function calendarLine(c: CalendarToday): string {
  if (c.count === 0) return "On your calendar today: no meetings.";
  const n = `${c.count} ${c.count === 1 ? "meeting" : "meetings"}`;
  return c.firstStart ? `On your calendar today: ${n}; the first starts at ${c.firstStart} Chicago time.` : `On your calendar today: ${n}.`;
}

// ---- Phone alert ------------------------------------------------------------------------------

/** The short alert: the top three only. The briefing's titles are counts, so no names travel. */
export function alertText(b: MorningBriefing): string {
  const lines = [`Kayla's Morning Briefing · ${b.dateLabel}`];
  if (b.topThree.length === 0) lines.push("Nothing is waiting on you this morning.");
  else {
    lines.push("What needs you today:");
    b.topThree.forEach((i, idx) => lines.push(`${idx + 1}. ${i.title}`));
    const more = b.attention.length - b.topThree.length;
    if (more > 0) lines.push(`…and ${more} more.`);
  }
  if (b.prepared.length) lines.push(`The team has ${b.prepared.length} ${b.prepared.length === 1 ? "kind of work" : "kinds of work"} ready for your approval.`);
  if (b.calendar) lines.push(calendarLine(b.calendar));
  lines.push("Open: https://1325.ai/admin-dashboard?tab=briefing");
  return lines.join("\n");
}

export type AlertStatus = "sent" | "failed" | "not_connected";

/** Post the alert to the owner's Slack channel. Only Slack's own confirmation counts as sent. */
export async function sendPhoneAlert(text: string): Promise<AlertStatus> {
  const lovable = Deno.env.get("LOVABLE_API_KEY");
  const key = Deno.env.get("SLACK_API_KEY");
  const channel = Deno.env.get("SLACK_CHANNEL_ID");
  if (!lovable || !key || !channel) return "not_connected";
  try {
    const res = await fetch(`${GATEWAY}/slack/api/chat.postMessage`, {
      method: "POST",
      headers: { Authorization: `Bearer ${lovable}`, "X-Connection-Api-Key": key, "Content-Type": "application/json" },
      body: JSON.stringify({ channel, text, username: "Kayla at 1325.AI", icon_emoji: ":sunrise:", unfurl_links: false }),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.ok) { console.warn(`[owner-connections] slack alert not sent: ${res.status} ${body?.error ?? ""}`); return "failed"; }
    return "sent";
  } catch (_e) {
    console.warn("[owner-connections] slack unreachable");
    return "failed";
  }
}
