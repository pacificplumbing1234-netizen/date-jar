/**
 * npm run events:discover -- livermore                      look for event feeds across the area
 * npm run events:discover -- livermore --site https://...   and on these sites too (repeatable)
 * npm run events:discover -- livermore --add                then add the ones that work to sources.json
 *
 * Every free and allowed way to find a city's events, done the same way for every city (Blake,
 * 2026-12-13). For each organizer the catalog already knows (the official sites of its theaters,
 * music rooms, wineries, museums, bookstores and gardens, and of every calendar entry's organizer),
 * plus any site named with --site, it:
 *   1. reads robots.txt, and never asks for a path it refuses;
 *   2. opens the site's front page and its calendar page once, and looks for a feed the page itself
 *      offers: a <link rel="alternate"> to a calendar or RSS feed, a link to an .ics or webcal
 *      address, a Google Calendar embed (its public .ics), a Bibliocommons or CivicPlus calendar;
 *   3. tries the addresses the common calendar systems publish at (The Events Calendar's ?ical=1,
 *      /events.ics, Simpleview's /event/rss/);
 *   4. reads each answer with the pipeline's own parsers and counts the future dated events in it;
 *      for a feed of names and links only, it reads two items' own pages to see whether they state
 *      their dates (then the feed can be used with "dates": "page").
 * One request a second to any one site, our own User-Agent, a refusal recorded and never worked
 * around, and nothing beyond a site's front page, its calendar page and the feed addresses above:
 * this finds feeds, it does not crawl sites for events. The report goes to .cache/feeds/<area>.json.
 */
import fs from "node:fs";
import path from "node:path";
import pLimit from "p-limit";
import { AREA_FILES, DATA_DIR, areaFile } from "../lib/areas";
import { readAreaData } from "../lib/area-data";
import { kmBetween } from "../lib/picker/geo";
import type { Place } from "../lib/schema";
import { fetchText } from "../pipeline/fetch";
import { parseIcs } from "../pipeline/ics";
import { parseFeed } from "../pipeline/normalize";
import { pageDates } from "../pipeline/pagefacts";
import { allowedByRobots } from "../pipeline/robots";
import { SOURCES, type Source } from "../pipeline/sources";

const args = process.argv.slice(2);
const id = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--site") ?? "";
if (!id) {
  console.error("npm run events:discover -- <area> [--site https://...] [--add]");
  process.exit(1);
}
const ADD = args.includes("--add");
const extra = args.flatMap((a, i) => (a === "--site" && args[i + 1] ? [args[i + 1]] : []));
const GAP_MS = 1100;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

/** Kinds whose places tend to keep an event calendar. */
const EVENT_KINDS = new Set(["theater", "live-music", "live-music-free", "comedy-show", "dance", "tourists-at-home", "bookstore-cafe", "wine-cider-tasting", "botanical-garden", "game-cafe", "cooking-class", "steam-train-carousel"]);

type Organizer = { origin: string; page: string; name: string; city: string; lat?: number; lng?: number; /** one place (a theater, a winery), so its events are there */ onePlace: boolean };
type Found = {
  organizer: string;
  city: string;
  site: string;
  feed: string;
  type: "ics" | "rss";
  future: number;
  withTime: number;
  withPlace: number;
  /** for a feed without dates: do its items' own pages state them? */
  pagesHaveDates?: boolean;
  how: string;
};

const data = readAreaData(id);
const places = data.area && (JSON.parse(fs.readFileSync(areaFile(id, AREA_FILES.places), "utf8")) as Place[]);
const nearestZone = (p: { lat?: number; lng?: number }) =>
  typeof p.lat === "number" && typeof p.lng === "number" ? [...places].filter((z) => !z.wide).sort((a, b) => kmBetween(a, p as { lat: number; lng: number }) - kmBetween(b, p as { lat: number; lng: number }))[0]?.id : undefined;

/** A site, whatever its scheme or a leading www: "danville.ca.gov" and "www.danville.ca.gov" are one. */
const siteOf = (u: string) => {
  try {
    return new URL(u).host.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
};
const originOf = (u: string) => {
  try {
    return new URL(u).origin;
  } catch {
    return null;
  }
};
const known = new Set(SOURCES.map((s) => siteOf(s.url)).filter((o): o is string => Boolean(o)));

// The organizers to look at: one per site.
const organizers = new Map<string, Organizer>();
/** Aggregators and ticket sellers list other people's events: never a source found this way. */
const AGGREGATOR = /funcheap|eventbrite|ticketmaster|allevents|patch\.com|yelp|facebook|instagram|meetup|feedburner|songkick|bandsintown|seatgeek|stubhub/i;
const add = (url: string, name: string, city: string, p: { lat?: number; lng?: number } = {}, onePlace = false) => {
  const origin = originOf(url);
  if (origin && AGGREGATOR.test(origin)) return;
  if (!origin || [...organizers.keys()].some((o) => siteOf(o) === siteOf(origin))) return;
  organizers.set(origin, { origin, page: url, name, city, lat: p.lat, lng: p.lng, onePlace });
};
for (const s of data.spots) if (s.status === "active" && s.kinds.some((k) => EVENT_KINDS.has(k))) add(s.url, s.name, s.city, s, true);
for (const r of [...data.recurring, ...data.annual]) add(r.url, r.venue ?? r.name, r.city, r);
for (const u of extra) add(u, new URL(u).host, data.area.name);

// Per site: one request a second.
const lastAt = new Map<string, number>();
async function polite(url: string, accept?: string) {
  const host = new URL(url).host;
  const wait = (lastAt.get(host) ?? 0) + GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastAt.set(host, Date.now());
  if (!(await allowedByRobots(url))) return { ok: false, status: -1, text: "", error: "robots" };
  return fetchText(url, { timeoutMs: 15_000, maxBytes: 3_000_000, accept });
}

/** Feed addresses a page itself offers. */
function offered(html: string, base: string): { url: string; how: string }[] {
  const out: { url: string; how: string }[] = [];
  const abs = (h: string) => {
    try {
      return new URL(h.replace(/^webcal:/i, "https:").replace(/&amp;/g, "&"), base).toString();
    } catch {
      return null;
    }
  };
  for (const m of html.matchAll(/<link[^>]+rel=["']alternate["'][^>]*>/gi)) {
    const tag = m[0];
    const type = /type=["']([^"']+)["']/i.exec(tag)?.[1] ?? "";
    const href = /href=["']([^"']+)["']/i.exec(tag)?.[1];
    const title = /title=["']([^"']+)["']/i.exec(tag)?.[1] ?? "";
    if (!href) continue;
    if (/calendar/i.test(type) || (/rss|atom/i.test(type) && /event|calendar/i.test(href + title))) {
      const u = abs(href);
      if (u) out.push({ url: u, how: "offered by the page" });
    }
  }
  for (const m of html.matchAll(/href=["']((?:webcal:|https?:)?[^"']*?(?:\.ics|ical=1|\/ical\/|format=ical)[^"']*)["']/gi)) {
    const u = abs(m[1]);
    if (u) out.push({ url: u, how: "a calendar link on the page" });
  }
  for (const m of html.matchAll(/calendar\.google\.com\/calendar\/(?:u\/\d+\/)?embed\?[^"'\s]*?src=([^&"'\s]+)/gi)) {
    const cal = decodeURIComponent(m[1]);
    out.push({ url: `https://calendar.google.com/calendar/ical/${encodeURIComponent(cal)}/public/basic.ics`, how: "a Google Calendar on the page" });
  }
  for (const m of html.matchAll(/https?:\/\/([a-z0-9-]+)\.bibliocommons\.com/gi)) out.push({ url: `https://gateway.bibliocommons.com/v2/libraries/${m[1]}/rss/events`, how: "a Bibliocommons calendar" });
  if (/CivicPlus|civicplus/i.test(html)) out.push({ url: new URL("/RSSFeed.aspx?ModID=58&CID=All-calendar.xml", base).toString(), how: "a CivicPlus city calendar" });
  return out;
}

/** The addresses the common calendar systems publish at. */
const COMMON = ["/events/?ical=1", "/?post_type=tribe_events&ical=1", "/events.ics", "/event/rss/", "/events/feed/"];

const sourceFor = (o: Organizer, url: string, type: "ics" | "rss", dates: Source["dates"]): Source => ({
  area: id,
  id: `probe-${new URL(url).host}`,
  name: o.name,
  url,
  homepage: o.page,
  use: "events",
  originality: 3,
  enabled: true,
  format: type,
  dates,
  lookaheadDays: 120,
  maxItems: 200,
});

async function look(o: Organizer): Promise<{ found: Found[]; refused: boolean }> {
  const found: Found[] = [];
  const tried = new Set<string>();
  let refused = false;
  const pages = [...new Set([o.origin + "/", o.page])];
  const candidates: { url: string; how: string }[] = [];
  for (const p of pages) {
    const res = await polite(p, "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5");
    if (!res.ok) {
      if (res.status === -1 || res.status === 403 || res.status === 429) refused = true;
      continue;
    }
    candidates.push(...offered(res.text, p));
    // Its calendar page, when the front page links one plainly.
    const cal = /href=["']([^"']*\/(?:events|calendar|whats-on|shows|upcoming)[^"'#?]*)["']/i.exec(res.text)?.[1];
    if (cal && p === o.origin + "/") {
      try {
        const calUrl = new URL(cal, p).toString();
        if (originOf(calUrl) === o.origin && !pages.includes(calUrl)) {
          const r2 = await polite(calUrl, "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5");
          if (r2.ok) {
            candidates.push(...offered(r2.text, calUrl));
            // A Squarespace calendar publishes its events as RSS at the page address.
            if (/squarespace/i.test(r2.text)) candidates.push({ url: `${calUrl}?format=rss`, how: "a Squarespace calendar" });
          }
        }
      } catch {
        // a link we cannot read: skip it
      }
    }
  }
  candidates.push(...COMMON.map((c) => ({ url: o.origin + c, how: "a common calendar address" })));
  // The Events Calendar answers at /?post_type=tribe_events too: the same calendar by another door.
  // Where robots.txt keeps us out of /events/ or /event/, that door is a way around it, so it is not tried
  // (San Francisco City Guides, December 2026).
  const eventsRefused = !(await allowedByRobots(o.origin + "/events/")) || !(await allowedByRobots(o.origin + "/event/"));
  for (const c of candidates) {
    if (tried.has(c.url)) continue;
    tried.add(c.url);
    if (eventsRefused && c.url.includes("post_type=tribe_events")) continue;
    const res = await polite(c.url, "text/calendar, application/rss+xml, application/xml;q=0.9, */*;q=0.5");
    if (!res.ok || !res.text) continue;
    const body = res.text.trimStart();
    try {
      if (body.startsWith("BEGIN:VCALENDAR")) {
        const items = parseIcs(body, sourceFor(o, c.url, "ics", "event"), today);
        if (items.length === 0) continue;
        found.push({ organizer: o.name, city: o.city, site: o.origin, feed: c.url, type: "ics", future: items.length, withTime: items.filter((i) => i.event?.startMin !== null).length, withPlace: items.filter((i) => i.event?.location).length, how: c.how });
      } else if (/^<\?xml|^<rss|^<feed/i.test(body)) {
        const fields = await parseFeed(body, sourceFor(o, c.url, "rss", "fields"));
        if (fields.length > 0) {
          found.push({ organizer: o.name, city: o.city, site: o.origin, feed: c.url, type: "rss", future: fields.filter((i) => (i.event?.date ?? "") >= today).length, withTime: fields.filter((i) => i.event?.startMin != null).length, withPlace: fields.filter((i) => i.event?.location).length, how: `${c.how} (dates in its own fields)` });
          continue;
        }
        const plain = await parseFeed(body, sourceFor(o, c.url, "rss", "title"));
        if (plain.length === 0) continue;
        // Names and links only: do the items' own pages state their dates?
        let withDates = 0;
        for (const item of plain.slice(0, 2)) {
          const page = await polite(item.url, "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5");
          if (page.ok && pageDates(page.text).some((d) => d.date >= today)) withDates++;
        }
        found.push({ organizer: o.name, city: o.city, site: o.origin, feed: c.url, type: "rss", future: withDates > 0 ? plain.length : 0, withTime: 0, withPlace: 0, pagesHaveDates: withDates > 0, how: `${c.how} (names and links; dates ${withDates > 0 ? "on each item's own page" : "not found on its pages"})` });
      }
    } catch {
      // not a feed we can read
    }
  }
  return { found, refused };
}

async function main() {
  const list = [...organizers.values()].filter((o) => !known.has(siteOf(o.origin)!));
  console.log(`[discover] ${id}: ${list.length} organizer site(s) to look at (${organizers.size - list.length} already have a feed in sources.json)`);
  const limit = pLimit(6);
  const results = await Promise.all(list.map((o) => limit(() => look(o))));
  const found = results.flatMap((r) => r.found);
  // One feed per organizer: the richest.
  const best = new Map<string, Found>();
  for (const f of found) {
    const score = (x: Found) => x.future * 2 + x.withTime + x.withPlace + (x.type === "ics" ? 5 : 0);
    const prev = best.get(f.site);
    if (!prev || score(f) > score(prev)) best.set(f.site, f);
  }
  const usable = [...best.values()].filter((f) => f.future > 0).sort((a, b) => b.future - a.future);
  const refused = list.filter((_, i) => results[i].refused).map((o) => o.origin);
  for (const f of usable) console.log(`  ${f.type.toUpperCase()}  ${String(f.future).padStart(3)} upcoming  ${f.organizer} (${f.city})  ${f.feed}  [${f.how}]`);
  console.log(`[discover] ${usable.length} usable feed(s); ${list.length - usable.length - refused.length} site(s) without one; ${refused.length} refused us`);
  const out = path.join(path.dirname(DATA_DIR), ".cache", "feeds", `${id}.json`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ area: id, checked: today, usable, refused, looked: list.map((o) => o.origin) }, null, 2) + "\n");
  console.log(`[discover] report: ${path.relative(process.cwd(), out).replace(/\\/g, "/")}`);

  if (!ADD) return;
  const file = areaFile(id, AREA_FILES.sources);
  const sources = JSON.parse(fs.readFileSync(file, "utf8")) as Omit<Source, "area">[];
  let added = 0;
  for (const f of usable) {
    const o = organizers.get(f.site)!;
    const sid = new URL(f.site).host.replace(/^www\./, "").replace(/\.[a-z]+$/, "").replace(/[^a-z0-9]+/g, "-");
    if (sources.some((s) => s.id === sid || siteOf(s.url) === siteOf(f.site))) continue;
    sources.push({
      id: sid,
      name: o.name,
      url: f.feed,
      homepage: o.page,
      use: "events",
      originality: 3,
      enabled: true,
      format: f.type,
      dates: f.type === "ics" ? "event" : f.pagesHaveDates ? "page" : "fields",
      // A single place's events are there; an organizer of events in many places only gives the town.
      place: o.onePlace ? { venue: o.name, city: o.city, ...(nearestZone(o) ? { zone: nearestZone(o) } : {}) } : { city: o.city },
      notes: `Found by events:discover on ${today}: ${f.how}. ${f.future} upcoming when found.`,
    });
    added++;
  }
  fs.writeFileSync(file, JSON.stringify(sources, null, 2) + "\n");
  console.log(`[discover] added ${added} feed(s) to ${path.relative(process.cwd(), file).replace(/\\/g, "/")}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
