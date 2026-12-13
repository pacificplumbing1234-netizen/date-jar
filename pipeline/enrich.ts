// npm run enrich   (also the last step of npm run pipeline)
//
// Fills in what a feed left out, from the event's own page: the same page the
// card links to. Blake allowed this on 2026-12-11, after seeing cards with no
// time and a guessed price next to listings that stated both, and asked that
// everything the page states be used so the cards have as few gaps as possible:
// the time, the price, the venue and its address, a map point when the page
// publishes one, whether tickets are being sold, and whether it is still on.
//
// The feeds still decide what is on. A page is only read for facts about an
// event already listed, under these rules:
//
// - robots.txt first, every time. A page that says no is left alone for good.
// - Two looks per event at most (data/pages.json remembers): once when it is
//   first listed, and once more in the two days before it happens, which is
//   when a cancellation, a sell-out or a late-posted time shows up.
// - At most one request a second to any one site, and a cap on pages per run.
// - Only what the page states is kept (pipeline/pagefacts.ts), and only gaps
//   are filled: nothing the feed gave is overwritten.
// - Hand-added events are not touched: a person already read their pages.
import path from "node:path";
import { kmBetween } from "../lib/picker/geo";
import { addDays, daysBetween, isoToPacific, pacific, pacificToDate } from "../lib/picker/time";
import { AREA_FILES, areaFile, inBox, listAreas } from "../lib/areas";
import { loadCatalog } from "../lib/catalog";
import { EventsFileSchema, type Area, type DatedEvent, type Place, type Spot, type Venue } from "../lib/schema";
import { fetchText } from "./fetch";
import { factsFromHtml, type PageFacts, type Span } from "./pagefacts";
import { allowedByRobots } from "./robots";
import { DATA_DIR, readJson, writeJson } from "./store";

export const PAGES_FILE = path.join(DATA_DIR, "pages.json");

/** What became of each event's page. Kept so a page is not asked for more often than the rules allow. */
export type PageLog = Record<
  string,
  {
    /** YYYY-MM-DD of the latest look (or refusal) */
    at: string;
    result: "read" | "not-allowed" | "failed";
    /** what the page has added so far */
    time: boolean;
    price: boolean;
    place?: boolean;
    /** how many times a failed read has been tried */
    tries?: number;
    /** how many times the page has been read: 1, or 2 after the look just before the date */
    looks?: number;
  }
>;

const MAX_PER_RUN = 120;
const MAX_TRIES = 2;
const GAP_MS = 1100;
const PAGE_BYTES = 1_500_000;
/** The second look happens this close to the date. */
const SOON_DAYS = 2;
/** A known place this close to an event's real map point is its zone. */
const ZONE_KM = 5;

// ---- places the catalog already knows exactly ------------------------------------------------

/** A spot or venue whose map point is already in the catalog, under every name it goes by. */
export interface KnownPlace {
  names: string[];
  lat: number;
  lng: number;
  address: string | null;
}

const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/^the /, "");

export function knownPlaces(spots: Pick<Spot, "name" | "address" | "city" | "lat" | "lng">[], venues: Venue[]): KnownPlace[] {
  const out: KnownPlace[] = [];
  for (const v of venues) {
    if (typeof v.lat === "number" && typeof v.lng === "number") out.push({ names: [v.name, ...v.aliases].map(plain), lat: v.lat, lng: v.lng, address: null });
  }
  for (const sp of spots) {
    if (typeof sp.lat !== "number" || typeof sp.lng !== "number") continue;
    // "BAMPFA (Berkeley Art Museum and Pacific Film Archive)" also goes by "BAMPFA".
    const names = [...new Set([sp.name, sp.name.split(" (")[0]].map(plain))];
    out.push({ names, lat: sp.lat, lng: sp.lng, address: sp.address ? [sp.address, sp.city].filter(Boolean).join(", ") : null });
  }
  return out;
}

/**
 * The catalog's place for a venue as an event names it. The names must agree:
 * the same, or the event's being the start of the catalog's fuller one ("UC
 * Botanical Garden" for "UC Botanical Garden at Berkeley"). A room is found by
 * its building ("Zellerbach Hall, Room 7"). Never the other way round: "Lake
 * Merritt Pergola" is not "Lake Merritt".
 */
export function findKnown(venue: string | null | undefined, known: KnownPlace[]): KnownPlace | null {
  if (!venue) return null;
  for (const said of [...new Set([venue, venue.split(",")[0]].map(plain))]) {
    if (said.length < 4) continue;
    const hit = known.find((k) => k.names.includes(said)) ?? (said.length >= 14 ? known.find((k) => k.names.some((n) => n.startsWith(`${said} `))) : undefined);
    if (hit) return hit;
  }
  return null;
}

/**
 * With a real map point, the zone stops being a reading of words: it is the
 * nearest known place, when one is close by. That corrects a wrong town and
 * sharpens "Oakland" to the neighborhood the venue is actually in.
 */
function zoneFor(zoneId: string, here: { lat: number; lng: number }, places: Place[]): string {
  const nearest = places.map((x) => ({ id: x.id, km: kmBetween(here, x) })).sort((a, b) => a.km - b.km)[0];
  return nearest && nearest.km <= ZONE_KM ? nearest.id : zoneId;
}

const dateOnly = (o: DatedEvent["occurrences"][number]) => !o.end && isoToPacific(o.start)?.minutes === 0;

/** What an event is still missing that its page might state. */
export function missing(e: DatedEvent): { time: boolean; price: boolean; place: boolean } {
  return {
    time: e.occurrences.some(dateOnly),
    price: !e.cost.free && e.cost.minPerPerson == null && e.cost.maxPerPerson == null,
    place: !e.address && e.lat == null,
  };
}

const at = (ymd: string, minutes: number) => pacificToDate(minutes >= 1440 ? addDays(ymd, 1) : ymd, minutes % 1440).toISOString();

export interface Applied {
  event: DatedEvent;
  time: boolean;
  price: boolean;
  place: boolean;
  /** set when the page says it is no longer something to go to */
  off: Exclude<PageFacts["status"], "on"> | null;
}

/** The event with what its page states filled in. Only gaps are filled: nothing the feed gave is changed. */
export function applyFacts(e: DatedEvent, facts: PageFacts, places: Place[] = []): Applied {
  let time = false;
  const occurrences = e.occurrences.map((o) => {
    if (!dateOnly(o)) return o;
    const ymd = isoToPacific(o.start)!.ymd;
    const span: Span | null = facts.times[ymd] ?? facts.anyDay;
    if (!span) return o;
    time = true;
    return { start: at(ymd, span.startMin), ...(span.endMin !== null ? { end: at(ymd, span.endMin) } : {}) };
  });

  let price = false;
  let cost = e.cost;
  if (missing(e).price && facts.price) {
    price = true;
    cost = { ...cost, free: facts.price.free, minPerPerson: facts.price.min, maxPerPerson: facts.price.max };
  }
  // The page's own words about paying, or that few tickets are left. Never over a note the feed gave.
  const note = facts.priceNote ?? (facts.limited ? "Few tickets were left when last checked." : null);
  if (note && !cost.note) cost = { ...cost, note };

  // Where it is. A venue or town the feed gave stays; the page adds the street address and, when it publishes one, a map point.
  let place = false;
  const next: DatedEvent = { ...e, occurrences, cost, rsvpRequired: e.rsvpRequired || facts.ticketed };
  const p = facts.place;
  if (p) {
    if (!next.venue && p.venue) next.venue = p.venue;
    if (!next.city && p.city) next.city = p.city;
    if (!next.address && p.address) {
      next.address = p.address;
      place = true;
    }
    if (next.lat == null && p.lat !== null && p.lng !== null) {
      next.lat = p.lat;
      next.lng = p.lng;
      place = true;
      // The zone was worked out from words: check it against the real point.
      next.zone = zoneFor(next.zone, { lat: p.lat, lng: p.lng }, places);
    }
  }
  return { event: next, time, price, place, off: facts.status === "on" ? null : facts.status };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface EnrichCounts {
  asked: number;
  times: number;
  prices: number;
  places: number;
  /** placed exactly because the venue is one the catalog already has */
  matched: number;
  /** looked at again just before the date */
  again: number;
  /** taken off the list: cancelled, postponed, moved online or sold out */
  off: number;
  notAllowed: number;
  failed: number;
  waiting: number;
}

const OFF_WORDS: Record<NonNullable<Applied["off"]>, string> = {
  cancelled: "cancelled",
  postponed: "postponed",
  online: "moved online",
  "sold-out": "sold out",
};

/**
 * Reads the pages of events that are missing something, and of events about to
 * happen. Returns the events with what was found (and without any the page says
 * are off), plus the updated log of pages read.
 */
export async function enrichEvents(
  events: DatedEvent[],
  pages: PageLog,
  now: Date,
  log: (msg: string) => void,
  opts: {
    places?: Place[];
    known?: KnownPlace[];
    /** the area's box: a map point a page gives outside it is not believed */
    box?: Area["box"];
    read?: typeof fetchText;
    allowed?: typeof allowedByRobots;
    gapMs?: number;
  } = {},
): Promise<{ events: DatedEvent[]; pages: PageLog; counts: EnrichCounts }> {
  const { places = [], known = [], box, read = fetchText, allowed = allowedByRobots, gapMs = GAP_MS } = opts;
  const today = pacific(now).ymd;
  const counts: EnrichCounts = { asked: 0, times: 0, prices: 0, places: 0, matched: 0, again: 0, off: 0, notAllowed: 0, failed: 0, waiting: 0 };
  const out: PageLog = {};
  const lastAsked = new Map<string, number>();
  const next: DatedEvent[] = [];

  for (const e of events) {
    const before = pages[e.id];
    if (before) out[e.id] = before; // the log only keeps events that are still listed
    const keep = () => next.push(e);
    if (e.id.startsWith("hand-")) {
      keep();
      continue;
    }

    const gap = missing(e);
    const nextDay = e.occurrences
      .map((o) => isoToPacific(o.start)?.ymd ?? "")
      .filter((ymd) => ymd >= today)
      .sort()[0];
    // The look just before the date: for an event read earlier, once, in its last two days.
    const second = Boolean(
      before && before.result === "read" && (before.looks ?? 1) < 2 && nextDay && daysBetween(today, nextDay) <= SOON_DAYS && before.at < addDays(nextDay, -SOON_DAYS),
    );
    const retry = before?.result === "failed" && (before.tries ?? 1) < MAX_TRIES && before.at !== today;
    const first = !before && (gap.time || gap.price || gap.place);
    if (!first && !retry && !second) {
      keep();
      continue;
    }
    if (counts.asked >= MAX_PER_RUN) {
      counts.waiting++;
      keep();
      continue;
    }

    let host: string;
    try {
      host = new URL(e.url).host;
    } catch {
      keep();
      continue;
    }
    if (!(await allowed(e.url))) {
      counts.notAllowed++;
      out[e.id] = { at: today, result: "not-allowed", time: false, price: false };
      keep();
      continue;
    }
    // One request a second to any one site, however many of its events are new.
    const wait = (lastAsked.get(host) ?? 0) + gapMs - Date.now();
    if (wait > 0) await sleep(wait);
    lastAsked.set(host, Date.now());
    counts.asked++;
    if (second) counts.again++;

    const res = await read(e.url, { timeoutMs: 12_000, maxBytes: PAGE_BYTES, accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5" });
    if (!res.ok) {
      // A second look that fails changes nothing: what the first look found still stands.
      if (!second) {
        counts.failed++;
        out[e.id] = { at: today, result: "failed", time: false, price: false, tries: (before?.tries ?? 0) + 1 };
      }
      log(`page not read (${res.error ?? res.status}): ${e.title}`);
      keep();
      continue;
    }
    const facts = factsFromHtml(res.text);
    // A point in another part of the state is a mistake on the page (or a head office), not this event's venue.
    if (box && facts.place && facts.place.lat !== null && facts.place.lng !== null && !inBox({ box }, { lat: facts.place.lat, lng: facts.place.lng })) {
      facts.place = { ...facts.place, lat: null, lng: null };
    }
    const got = applyFacts(e, facts, places);
    if (got.off) {
      counts.off++;
      log(`taken off the list, the page says it is ${OFF_WORDS[got.off]}: ${e.title}`);
      delete out[e.id];
      continue;
    }
    if (got.time) counts.times++;
    if (got.price) counts.prices++;
    if (got.place) counts.places++;
    out[e.id] = {
      at: today,
      result: "read",
      time: got.time || Boolean(before?.time),
      price: got.price || Boolean(before?.price),
      place: got.place || Boolean(before?.place),
      looks: second ? 2 : 1,
    };
    next.push(got.event);
  }
  // Last, with no page read at all: an event at a venue the catalog already has is placed at that venue's own
  // map point (a film at the museum, a walk from the rose garden). Hand-added events included.
  // The same goes for a venue another event's page has just placed: one garden, one address, however many classes it lists.
  const learned: KnownPlace[] = next
    .filter((e) => e.venue && typeof e.lat === "number" && typeof e.lng === "number")
    .map((e) => ({ names: [plain(e.venue!)], lat: e.lat!, lng: e.lng!, address: e.address ?? null }));
  const everywhere = [...known, ...learned];
  const placed = next.map((e) => {
    if (e.lat != null) return e;
    const k = findKnown(e.venue, everywhere);
    if (!k) return e;
    counts.matched++;
    return { ...e, lat: k.lat, lng: k.lng, address: e.address ?? k.address ?? undefined, zone: zoneFor(e.zone, k, places) };
  });
  return { events: placed, pages: out, counts };
}

export const loadPages = (): PageLog => readJson<PageLog>(PAGES_FILE, {});

export function describe(c: EnrichCounts): string {
  const extra = [
    c.again && `${c.again} of them a second look before the date`,
    c.off && `${c.off} taken off the list`,
    c.notAllowed && `${c.notAllowed} not allowed by the site`,
    c.failed && `${c.failed} could not be read`,
    c.waiting && `${c.waiting} left for the next run`,
  ].filter(Boolean);
  return `pages read: ${c.asked}, giving ${c.times} time(s), ${c.prices} price(s) and ${c.places} address(es); ${c.matched} more placed at a venue the catalog knows${extra.length ? ` (${extra.join(", ")})` : ""}`;
}

// ---- run on its own -----------------------------------------------------------------------

async function main() {
  const pages = loadPages();
  // The log is one file for every area. Each area's pass hands back only the entries of events it
  // still lists, so the file is put together again from those.
  const kept: PageLog = {};
  const dry = process.argv.includes("--dry");
  for (const area of listAreas()) {
    const file = areaFile(area.id, AREA_FILES.events);
    const current = readJson<{ generatedAt?: string; events: DatedEvent[] }>(file, { events: [] });
    if (!current.events?.length) continue;
    const places = readJson<Place[]>(areaFile(area.id, AREA_FILES.places), []);
    const venues = readJson<Venue[]>(areaFile(area.id, AREA_FILES.venues), []);
    const log = (msg: string) => console.log(`[enrich:${area.id}] ${msg}`);
    const known = knownPlaces(loadCatalog(area.id).spots, venues);
    const got = await enrichEvents(current.events, pages, new Date(), log, { places, known, box: area.box });
    log(describe(got.counts));
    Object.assign(kept, got.pages);
    if (dry) log("dry run: nothing written");
    else writeJson(file, EventsFileSchema.parse({ generatedAt: current.generatedAt ?? new Date().toISOString(), events: got.events }));
  }
  if (!dry) writeJson(PAGES_FILE, kept);
}

if (/enrich\.ts$/.test(process.argv[1] ?? "")) {
  main().catch((err) => {
    console.error(`[enrich] FAILED: ${err instanceof Error ? err.message : err}`);
    process.exit(1);
  });
}
