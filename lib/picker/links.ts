// Links out: Google Maps deep links (free, no key) and a calendar file made on
// the phone (no API).
import { addDays, pacificToDate } from "./time";
import type { Candidate } from "./types";

export function mapsUrl(query: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function icsStamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function icsText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Lines longer than 75 bytes must be folded (RFC 5545). */
function fold(line: string): string {
  const parts: string[] = [];
  let rest = line;
  while (rest.length > 73) {
    parts.push(rest.slice(0, 73));
    rest = " " + rest.slice(73);
  }
  parts.push(rest);
  return parts.join("\r\n");
}

/**
 * The clock time the calendar entry can honestly use: the start the listing
 * gave, or an arrival the app worked out from the real sunset or sunrise.
 * Anything else has no true time, so it becomes an all-day entry.
 */
export function calendarStart(c: Candidate): number | null {
  if (c.startMin !== null && !c.flags.timeUnknown) return c.startMin;
  if (c.timeNote && c.part === null) return c.suggestedStart;
  return null;
}

export function buildIcs(c: Candidate, now: Date = new Date()): string {
  const at = calendarStart(c);
  const details = [c.summary, c.timeNote, c.tips, c.url ? `Listing: ${c.url}` : null].filter(Boolean).join("\n");
  let when: string[];
  let uidStamp: string;
  if (at === null) {
    const day = c.date.replace(/-/g, "");
    when = [`DTSTART;VALUE=DATE:${day}`, `DTEND;VALUE=DATE:${addDays(c.date, 1).replace(/-/g, "")}`];
    uidStamp = day;
  } else {
    const start = pacificToDate(c.date, at);
    const endMin = c.startMin !== null && at === c.startMin && c.endMin !== null ? c.endMin : at + Math.max(30, c.minutes);
    const end = new Date(start.getTime() + (endMin - at) * 60_000);
    when = [`DTSTART:${icsStamp(start)}`, `DTEND:${icsStamp(end)}`];
    uidStamp = String(start.getTime());
  }
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Date Jar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${c.id.replace(/[^a-zA-Z0-9-]/g, "-")}-${uidStamp}@date-jar`,
    `DTSTAMP:${icsStamp(now)}`,
    ...when,
    `SUMMARY:${icsText(`Date: ${c.title}`)}`,
    c.mapsQuery ? `LOCATION:${icsText(c.mapsQuery)}` : null,
    details ? `DESCRIPTION:${icsText(details)}` : null,
    c.url ? `URL:${c.url}` : null,
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter((l): l is string => l !== null);
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** Hands the calendar file to the phone, which offers to add it. */
export function downloadIcs(c: Candidate): void {
  const blob = new Blob([buildIcs(c)], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "date-night.ics";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
