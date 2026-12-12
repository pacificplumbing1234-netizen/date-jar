// The shared calendar: every locked-in date of a jar as one iCalendar feed.
// Each phone subscribes to it once (Settings), and from then on a date locked
// in on either phone shows up in both calendars, and a cancelled one goes away.
// Only real plans are in it: something still waiting for an answer is not a date.
import { planTitle } from "../format";
import { fold, icsStamp, icsText } from "../picker/links";
import { addDays, pacific, pacificToDate } from "../picker/time";
import type { DateEntry } from "../picker/types";
import { isPlan, type Ritual } from "./doc";

/** How long an entry runs when the plan did not say (plans saved before that was kept). */
const USUAL_MINUTES = 120;
/** Past dates stay in the calendar this long. */
const KEEP_PAST_DAYS = 90;

const pad = (n: number) => String(n).padStart(2, "0");

/** Pacific time spelled out for calendar apps, so a weekly entry stays at 8pm through the clock changes. */
const PACIFIC = [
  "BEGIN:VTIMEZONE",
  "TZID:America/Los_Angeles",
  "BEGIN:DAYLIGHT",
  "TZOFFSETFROM:-0800",
  "TZOFFSETTO:-0700",
  "TZNAME:PDT",
  "DTSTART:19700308T020000",
  "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU",
  "END:DAYLIGHT",
  "BEGIN:STANDARD",
  "TZOFFSETFROM:-0700",
  "TZOFFSETTO:-0800",
  "TZNAME:PST",
  "DTSTART:19701101T020000",
  "RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU",
  "END:STANDARD",
  "END:VTIMEZONE",
];

/**
 * Jar night as one weekly entry: a named day and time, with an alert at that
 * time. One entry a week and one alert, never more. Whether the alert sounds is
 * up to the phone (a subscribed calendar can have its alerts switched off).
 */
function ritualEvent(ritual: Ritual, now: Date): string[] {
  const today = pacific(now);
  const first = addDays(today.ymd, (ritual.day - today.weekday + 7) % 7);
  const at = (minute: number) => `${first.replace(/-/g, "")}T${pad(Math.floor(minute / 60) % 24)}${pad(minute % 60)}00`;
  return [
    "BEGIN:VEVENT",
    "UID:jar-night@date-jar",
    `DTSTAMP:${icsStamp(now)}`,
    `DTSTART;TZID=America/Los_Angeles:${at(ritual.minute)}`,
    "DURATION:PT15M",
    "RRULE:FREQ=WEEKLY",
    "SUMMARY:Jar night",
    `DESCRIPTION:${icsText("Pick the next date together. Open Date Jar and tap Surprise us.")}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "DESCRIPTION:Jar night",
    "TRIGGER:PT0M",
    "END:VALARM",
    "END:VEVENT",
  ];
}

/** Jar night alone, as a calendar file. For a phone that is not linked: the shared calendar already carries it. */
export function buildRitualIcs(ritual: Ritual, now: Date = new Date()): string {
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Date Jar//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", ...PACIFIC, ...ritualEvent(ritual, now), "END:VCALENDAR"].map(fold).join("\r\n") + "\r\n";
}

/** One locked-in date as a calendar entry: the same entry in the shared calendar and in a file for one phone. */
function planEvent(d: DateEntry, now: Date): string[] {
  let when: string[];
  if (d.startMin === null) {
    // No true clock time (a sunset to catch, a market that runs all morning): an all-day entry.
    const day = d.date.replace(/-/g, "");
    when = [`DTSTART;VALUE=DATE:${day}`, `DTEND;VALUE=DATE:${addDays(d.date, 1).replace(/-/g, "")}`];
  } else {
    const start = pacificToDate(d.date, d.startMin);
    const end = new Date(start.getTime() + (d.minutes ?? USUAL_MINUTES) * 60_000);
    when = [`DTSTART:${icsStamp(start)}`, `DTEND:${icsStamp(end)}`];
  }
  const second = d.then ? `${d.then.order === "after" ? "Then" : "First"}: ${d.then.title}${d.then.url ? `. ${d.then.url}` : ""}` : null;
  const details = [d.timeNote, second, d.url ? `Listing: ${d.url}` : null, d.mapsUrl ? `Map: ${d.mapsUrl}` : null].filter(Boolean).join("\n");
  return [
    "BEGIN:VEVENT",
    `UID:${d.id.replace(/[^a-zA-Z0-9-]/g, "-")}@date-jar`,
    `DTSTAMP:${icsStamp(now)}`,
    ...when,
    `SUMMARY:${icsText(`Date: ${planTitle(d)}`)}`,
    d.where ? `LOCATION:${icsText(d.where)}` : null,
    details ? `DESCRIPTION:${icsText(details)}` : null,
    d.url ? `URL:${d.url}` : null,
    "END:VEVENT",
  ].filter((l): l is string => l !== null);
}

/**
 * One locked-in date as a calendar file, for the phone it is opened on
 * ("Add to calendar" on the locked-in screen). It carries the same id as the
 * shared calendar's entry for that date.
 */
export function buildPlanIcs(d: DateEntry, now: Date = new Date()): string {
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Date Jar//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", ...planEvent(d, now), "END:VCALENDAR"].map(fold).join("\r\n") + "\r\n";
}

export function buildFeed(dates: DateEntry[], now: Date = new Date(), ritual: Ritual | null = null): string {
  const oldest = addDays(pacific(now).ymd, -KEEP_PAST_DAYS);
  const events = dates
    .filter((d) => isPlan(d) && d.date >= oldest)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.startMin ?? 0) - (b.startMin ?? 0))
    .flatMap((d) => planEvent(d, now));
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Date Jar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Date Jar",
    // A hint only: each calendar app decides how often it really looks.
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
    ...(ritual ? [...PACIFIC, ...ritualEvent(ritual, now)] : []),
    ...events,
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}
