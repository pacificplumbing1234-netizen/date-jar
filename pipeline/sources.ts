import { ROBOTS_TOKEN, USER_AGENT } from "../lib/site";

export { ROBOTS_TOKEN, USER_AGENT };

/**
 * How close a source is to the original listing. Used by dedupe to keep the
 * most original version of an event that runs in several places.
 * 3 = the organizer, 2 = a local newsroom or visitor bureau, 1 = a listings aggregator.
 */
export type Originality = 1 | 2 | 3;

export interface Source {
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
   */
  dates?: "title" | "pubdate" | "event";
  /** A one-place or one-town source: where its events are when the listing does not say. `zone` is an id in data/places.json. */
  place?: { venue?: string; city?: string; zone?: string };
  /** Calendar categories to keep (any match). Empty or missing keeps everything. */
  keep?: string[];
  /** Calendar categories to drop (any match). */
  drop?: string[];
  /** How many of the soonest upcoming entries to take per fetch. */
  maxItems?: number;
  /** How far ahead a calendar entry may be, in days. */
  lookaheadDays?: number;
}

export const MAX_ITEMS_PER_FEED = 40;

// Official feeds and calendar exports only (PLAN.md section 6). robots.txt is
// read before each fetch (pipeline/robots.ts). Never scrape, never work around
// a block. How each source was found and judged: docs/research/sources-2026-12.md.
export const SOURCES: Source[] = [
  {
    id: "funcheap",
    name: "Funcheap",
    url: "https://feeds.feedburner.com/funcheapsf_recent_added_events",
    homepage: "https://sf.funcheap.com/",
    use: "events",
    originality: 1,
    enabled: true,
    notes:
      "Recently added events, the backbone for this week. Only 10 items per fetch and they can arrive in bursts, so the collector polls every 2 hours. Titles carry the date and price ('12/11/26: Name - FREE'). Multi-day events appear once per date.",
  },

  // ---- organizers' own calendars (iCalendar exports) -------------------------
  {
    id: "oakland-art-murmur",
    name: "Oakland Art Murmur",
    url: "https://oaklandartmurmur.org/events/?ical=1",
    homepage: "https://oaklandartmurmur.org/events/",
    use: "events",
    originality: 3,
    enabled: true,
    format: "ics",
    dates: "event",
    place: { city: "Oakland", zone: "oakland" },
    drop: ["Ongoing Exhibitions"],
    notes: "Gallery openings, artist talks and art walks from Oakland's gallery association. Each entry names the gallery and its address.",
  },
  {
    id: "bampfa",
    name: "BAMPFA",
    url: "https://bampfa.org/events/upcoming.ics",
    homepage: "https://bampfa.org/visit/calendar",
    use: "events",
    originality: 3,
    enabled: true,
    format: "ics",
    dates: "event",
    place: { venue: "BAMPFA", city: "Berkeley", zone: "downtown-berkeley" },
    maxItems: 25,
    lookaheadDays: 14,
    notes: "Film screenings and gallery events at the Berkeley Art Museum and Pacific Film Archive. A busy calendar, so only the next two weeks are taken.",
  },
  {
    id: "ucb-arts",
    name: "UC Berkeley events (performing arts)",
    url: "https://events.berkeley.edu/live/ical/events/category/Performing%20Arts",
    homepage: "https://events.berkeley.edu/",
    use: "events",
    originality: 3,
    enabled: true,
    format: "ics",
    dates: "event",
    place: { city: "Berkeley", zone: "uc-berkeley" },
    maxItems: 30,
    notes: "Concerts, dance and theater on campus, including the free noon concerts. The category feed, not the whole campus calendar (which is 1.7 MB).",
  },
  {
    id: "ucb-talks",
    name: "UC Berkeley events (lectures)",
    url: "https://events.berkeley.edu/live/ical/events/category/Lectures",
    homepage: "https://events.berkeley.edu/",
    use: "events",
    originality: 3,
    enabled: true,
    format: "ics",
    dates: "event",
    place: { city: "Berkeley", zone: "uc-berkeley" },
    drop: ["Academic"],
    maxItems: 25,
    lookaheadDays: 14,
    notes: "Public lectures. Entries also marked Academic (department seminars) are dropped.",
  },
  {
    id: "chabot",
    name: "Chabot Space and Science Center",
    url: "https://chabotspace.org/calendar/?ical=1",
    homepage: "https://chabotspace.org/calendar/",
    use: "events",
    originality: 3,
    // Switched off on 2026-12-11: the site answers this computer but refuses GitHub's servers
    // (HTTP 403), which is where the collector runs. A refusal is not worked around.
    enabled: false,
    format: "ics",
    dates: "event",
    place: { venue: "Chabot Space and Science Center", city: "Oakland", zone: "montclair" },
    keep: ["Adults 18+", "Night"],
    notes:
      "Telescope nights, adult evenings and festivals. Kept only when marked for adults or at night. Off: refuses requests from GitHub's servers. The free telescope viewings are recurring rules already.",
  },
  {
    id: "uc-botanical-garden",
    name: "UC Botanical Garden",
    url: "https://botanicalgarden.berkeley.edu/events/month/?ical=1",
    homepage: "https://botanicalgarden.berkeley.edu/events/",
    use: "events",
    originality: 3,
    enabled: true,
    format: "ics",
    dates: "event",
    place: { venue: "UC Botanical Garden", city: "Berkeley", zone: "berkeley" },
    notes: "Garden walks, workshops and seasonal events.",
  },
  {
    id: "ruth-bancroft-garden",
    name: "Ruth Bancroft Garden",
    url: "https://www.ruthbancroftgarden.org/events/list/?ical=1",
    homepage: "https://www.ruthbancroftgarden.org/events/",
    use: "events",
    originality: 3,
    enabled: true,
    format: "ics",
    dates: "event",
    place: { venue: "Ruth Bancroft Garden", city: "Walnut Creek", zone: "walnut-creek" },
    notes: "A dry garden in Walnut Creek with evening lights, tours and classes.",
  },
  {
    id: "oacc",
    name: "Oakland Asian Cultural Center",
    url: "https://oacc.cc/events/?ical=1",
    homepage: "https://oacc.cc/events/",
    use: "events",
    originality: 3,
    enabled: true,
    format: "ics",
    dates: "event",
    place: { venue: "Oakland Asian Cultural Center", city: "Oakland", zone: "oakland-chinatown" },
    notes: "Performances, exhibits and festivals in Oakland Chinatown. A small calendar.",
  },
  {
    id: "bike-east-bay",
    name: "Bike East Bay",
    url: "https://bikeeastbay.org/events/?ical=1",
    homepage: "https://bikeeastbay.org/events/",
    use: "events",
    originality: 3,
    enabled: true,
    format: "ics",
    dates: "event",
    keep: ["Group Rides", "Community Events"],
    notes: "Group rides and community bike events. Classes and volunteer shifts are left out.",
  },
  {
    id: "point-richmond",
    name: "Point Richmond",
    url: "https://www.pointrichmond.com/events/?ical=1",
    homepage: "https://www.pointrichmond.com/events/",
    use: "events",
    originality: 2,
    enabled: true,
    format: "ics",
    dates: "event",
    place: { city: "Richmond", zone: "point-richmond" },
    notes: "The neighborhood's own calendar: movies on the Red Oak Victory, music at small halls, the kind of thing no big listing carries.",
  },

  // ---- visitor bureau --------------------------------------------------------
  {
    id: "visit-oakland",
    name: "Visit Oakland",
    url: "https://www.visitoakland.com/event/rss/",
    homepage: "https://www.visitoakland.com/events/",
    use: "events",
    originality: 2,
    enabled: true,
    dates: "pubdate",
    place: { city: "Oakland", zone: "oakland" },
    maxItems: 30,
    notes:
      "The visitor bureau's calendar: what is on today and tomorrow, each item dated with the day it is on. Organizers submit their own listings. No clock time in the feed, so cards say to check the listing.",
  },

  // ---- newsrooms (openings only, milestone 8) --------------------------------
  {
    id: "berkeleyside",
    name: "Berkeleyside",
    url: "https://www.berkeleyside.org/feed",
    homepage: "https://www.berkeleyside.org/",
    use: "openings",
    originality: 2,
    enabled: true,
    notes:
      "Main feed. Keep only Nosh openings posts, by title and category. The Nosh openings tag feed was refused under robots.txt on 2026-12-10, so it is not used.",
  },
  {
    id: "oaklandside",
    name: "The Oaklandside",
    url: "https://oaklandside.org/feed/",
    homepage: "https://oaklandside.org/",
    use: "openings",
    originality: 2,
    enabled: true,
    notes: "Main feed. Keep only Nosh openings posts.",
  },
];

export function sourceById(id: string): Source | undefined {
  return SOURCES.find((s) => s.id === id);
}
