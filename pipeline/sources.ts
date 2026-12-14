import { areaIds, readSources } from "../lib/areas";
import { ROBOTS_TOKEN, USER_AGENT } from "../lib/site";

export { ROBOTS_TOKEN, USER_AGENT };

/**
 * How close a source is to the original listing. Used by dedupe to keep the
 * most original version of an event that runs in several places.
 * 3 = the organizer, 2 = a local newsroom or visitor bureau, 1 = a listings aggregator.
 */
export type Originality = 1 | 2 | 3;

export interface Source {
  /** The area whose sources.json lists it. Its events are placed among that area's zones and venues. */
  area: string;
  id: string;
  name: string;
  url: string;
  homepage: string;
  /** events = dated listings for this week; openings = restaurant openings posts only */
  use: "events" | "openings";
  originality: Originality;
  enabled: boolean;
  notes?: string;
  /** "rss" (the default) or "ics", an iCalendar export of the organizer's own calendar */
  format?: "rss" | "ics";
  /**
   * Where an item's event date comes from:
   * "title" (the default): the Funcheap title, "12/11/26: Name - FREE".
   * "pubdate": the feed dates each item with the day the event is on.
   * "event": the calendar entry itself (every ics source).
   * "fields": the feed gives each item its event day, time and place in fields of its own, beside
   *   the usual ones (library calendars on Bibliocommons, city calendars on CivicPlus).
   * "page": the feed lists events by name and link only; each new item's own page is read once, when
   *   it is first seen, for its days (pipeline/pagefacts.ts, pageDates). That read counts as the
   *   first of the two looks an event's page may have (pipeline/enrich.ts).
   */
  dates?: "title" | "pubdate" | "event" | "fields" | "page";
  /** A one-place or one-town source: where its events are when the listing does not say. `zone` is an id in the area's places.json. */
  place?: { venue?: string; city?: string; zone?: string };
  /** Calendar categories to keep (any match). Empty or missing keeps everything. */
  keep?: string[];
  /** Calendar categories to drop (any match). */
  drop?: string[];
  /** How many of the soonest upcoming entries to take per fetch. */
  maxItems?: number;
  /** How far ahead a calendar entry may be, in days. */
  lookaheadDays?: number;
  /** Other areas this feed also serves; each reads its listings for itself (SourceSchema in lib/schema.ts). */
  alsoFor?: string[];
}

/** Whether an area reads a source's listings: its own source, or one that also serves it. */
export function servesArea(source: Pick<Source, "area" | "alsoFor">, area: string): boolean {
  return source.area === area || Boolean(source.alsoFor?.includes(area));
}

export const MAX_ITEMS_PER_FEED = 40;

// Official feeds and calendar exports only (PLAN.md section 6). robots.txt is
// read before each fetch (pipeline/robots.ts). Never scrape, never work around
// a block. Each area keeps its own list in data/areas/<id>/sources.json, so a new
// town's feeds are data, not code (docs/new-area.md). How the first ones were
// found and judged: docs/research/sources-2026-12.md.
function loadSources(): Source[] {
  return areaIds().flatMap((area) => readSources(area).map((s) => ({ ...s, area })));
}

export const SOURCES: Source[] = loadSources();

export function sourceById(id: string): Source | undefined {
  return SOURCES.find((s) => s.id === id);
}
