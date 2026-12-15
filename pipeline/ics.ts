// Calendar exports (iCalendar, RFC 5545). Many local organizers publish one:
// it is the organizer's own listing, with a real date, time, place and link,
// which is as close to the source as an event can get. Only what the file
// states is kept. An entry in a time zone we cannot place is skipped, never
// guessed at.
import { canonicalizeUrl, decodeEntities, idForUrl, stripHtml, type RawItem } from "./normalize";
import type { Source } from "./sources";

interface IcsEvent {
  summary: string;
  description: string;
  location: string;
  url: string;
  categories: string[];
  /** YYYY-MM-DD in Pacific time */
  date: string;
  /** minutes after midnight, Pacific. null for an all-day entry */
  startMin: number | null;
  endMin: number | null;
  startIso: string;
}

const unescape = (s: string) => s.replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1");

const PACIFIC = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Los_Angeles",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function pacificParts(d: Date): { date: string; minutes: number } {
  const p = Object.fromEntries(PACIFIC.formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

/** A DTSTART or DTEND as a Pacific day and time. null when the zone is one we do not handle. */
export function icsTime(params: string, value: string): { date: string; minutes: number | null } | null {
  const v = value.trim();
  const day = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
  if (day) return { date: `${day[1]}-${day[2]}-${day[3]}`, minutes: null };
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(v);
  if (!m) return null;
  const tzid = /TZID=([^;:]+)/i.exec(params)?.[1]?.replace(/^"|"$/g, "") ?? null;
  // Only the trailing Z means universal time. A zone *named* UTC is a WordPress calendar whose owner never set
  // the site's time zone, and the hours in it are the ones on their own wall: Fort Mason Center's 1 pm tours and
  // Chico Performances' 7:30 pm shows are both written that way (2026-12-15), and were being read as 5 am and 11:30 am.
  if (m[7] === "Z") return pacificParts(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])));
  // A local time with no zone is the organizer's own clock, and every area is on Pacific time (AreaSchema allows no other yet).
  if (tzid === null || /^(America\/Los_Angeles|US\/Pacific|PST8PDT|UTC|Etc\/UTC|GMT)$/i.test(tzid)) {
    return { date: `${m[1]}-${m[2]}-${m[3]}`, minutes: +m[4] * 60 + +m[5] };
  }
  return null;
}

export function parseIcsEvents(text: string): IcsEvent[] {
  // Long lines are folded onto the next line with a leading space or tab.
  const lines = text.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  const out: IcsEvent[] = [];
  let cur: Map<string, { params: string; value: string }> | null = null;
  for (const line of lines) {
    if (line === "BEGIN:VEVENT") {
      cur = new Map();
      continue;
    }
    if (line === "END:VEVENT") {
      if (cur) {
        const get = (k: string) => cur!.get(k);
        const start = get("DTSTART") ? icsTime(get("DTSTART")!.params, get("DTSTART")!.value) : null;
        const end = get("DTEND") ? icsTime(get("DTEND")!.params, get("DTEND")!.value) : null;
        const summary = stripHtml(unescape(get("SUMMARY")?.value ?? ""));
        if (start && summary) {
          const startMin = start.minutes;
          // An end on another day (a show past midnight) keeps only its start.
          const endMin = startMin !== null && end && end.minutes !== null && end.date === start.date && end.minutes > startMin ? end.minutes : null;
          out.push({
            summary,
            description: stripHtml(unescape(get("DESCRIPTION")?.value ?? "")),
            location: stripHtml(unescape(get("LOCATION")?.value ?? "")),
            url: unescape(get("URL")?.value ?? "").trim(),
            categories: unescape(get("CATEGORIES")?.value ?? "")
              .split(",")
              .map((c) => decodeEntities(c).trim())
              .filter(Boolean),
            date: start.date,
            startMin,
            endMin,
            startIso: `${start.date}T${String(Math.floor((startMin ?? 0) / 60)).padStart(2, "0")}:${String((startMin ?? 0) % 60).padStart(2, "0")}:00`,
          });
        }
      }
      cur = null;
      continue;
    }
    if (!cur) continue;
    const m = /^([A-Za-z-]+)((?:;[^:]*)?):(.*)$/.exec(line);
    // The first value wins: a second DTSTART or SUMMARY in one entry is not something to merge.
    if (m && !cur.has(m[1].toUpperCase())) cur.set(m[1].toUpperCase(), { params: m[2], value: m[3] });
  }
  return out;
}

const DAY_MS = 86_400_000;

/**
 * A calendar export as inbox items: the soonest upcoming entries, inside the
 * source's look-ahead, after its category filter. The same event on two dates
 * is two items (the daily run groups them into one event).
 */
export function parseIcs(text: string, source: Source, today: string): RawItem[] {
  const keep = (source.keep ?? []).map((c) => c.toLowerCase());
  const drop = (source.drop ?? []).map((c) => c.toLowerCase());
  const last = new Date(Date.parse(`${today}T12:00:00Z`) + (source.lookaheadDays ?? 21) * DAY_MS).toISOString().slice(0, 10);
  const items: RawItem[] = [];
  const seen = new Set<string>();
  const events = parseIcsEvents(text)
    .filter((e) => e.date >= today && e.date <= last)
    .sort((a, b) => a.startIso.localeCompare(b.startIso));
  for (const e of events) {
    const cats = e.categories.map((c) => c.toLowerCase());
    if (keep.length > 0 && !cats.some((c) => keep.includes(c))) continue;
    if (cats.some((c) => drop.includes(c))) continue;
    const url = canonicalizeUrl(e.url || source.homepage);
    if (!url) continue;
    // A repeating event keeps one URL for every date, so the date is part of the id.
    const id = idForUrl(`${url}|${e.date}|${e.startMin ?? "day"}`);
    if (seen.has(id)) continue;
    seen.add(id);
    items.push({
      id,
      title: e.summary,
      url,
      sourceId: source.id,
      sourceName: source.name,
      rssCategories: e.categories,
      publishedAt: null,
      description: e.description.length > 600 ? `${e.description.slice(0, 597).trimEnd()}...` : e.description,
      event: { date: e.date, startMin: e.startMin, endMin: e.endMin, location: e.location || null },
    });
    if (items.length >= (source.maxItems ?? 40)) break;
  }
  return items;
}
