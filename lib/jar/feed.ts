// The shared calendar: every locked-in date of a jar as one iCalendar feed.
// Each phone subscribes to it once (Settings), and from then on a date locked
// in on either phone shows up in both calendars, and a cancelled one goes away.
// Only real plans are in it: something still waiting for an answer is not a date.
import { planTitle } from "../format";
import { fold, icsStamp, icsText } from "../picker/links";
import { addDays, pacific, pacificToDate } from "../picker/time";
import type { DateEntry } from "../picker/types";
import { isPlan } from "./doc";

/** How long an entry runs when the plan did not say (plans saved before that was kept). */
const USUAL_MINUTES = 120;
/** Past dates stay in the calendar this long. */
const KEEP_PAST_DAYS = 90;

export function buildFeed(dates: DateEntry[], now: Date = new Date()): string {
  const oldest = addDays(pacific(now).ymd, -KEEP_PAST_DAYS);
  const events = dates
    .filter((d) => isPlan(d) && d.date >= oldest)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.startMin ?? 0) - (b.startMin ?? 0))
    .flatMap((d) => {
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
    });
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
    ...events,
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}
