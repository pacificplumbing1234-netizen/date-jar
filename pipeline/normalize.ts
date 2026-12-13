import { createHash } from "node:crypto";
import Parser from "rss-parser";
import { MAX_ITEMS_PER_FEED, type Source } from "./sources";

export interface RawItem {
  /** sha1(canonicalUrl).slice(0, 12) */
  id: string;
  title: string;
  /** canonical: tracking params and fragments stripped */
  url: string;
  sourceId: string;
  sourceName: string;
  rssCategories: string[];
  /** ISO timestamp, or null when the feed gave no usable date */
  publishedAt: string | null;
  /** HTML stripped, max 600 chars */
  description: string;
  imageUrl?: string;
  /**
   * When the source itself dates the event (a calendar export, or a feed that
   * dates each item with the day it is on): the day in Pacific time, the clock
   * times when the source gives them, and the place as the source wrote it.
   * Funcheap items have none: their date is in the title.
   */
  event?: { date: string; startMin: number | null; endMin: number | null; location: string | null };
  /** the item's own page was read for its date when it was collected (a "page" source): its first look */
  pageRead?: boolean;
}

type MediaNode = { $?: { url?: string; width?: string; medium?: string; type?: string } };

type FeedItem = {
  title?: string;
  link?: string;
  guid?: string;
  isoDate?: string;
  pubDate?: string;
  content?: string;
  contentSnippet?: string;
  summary?: string;
  categories?: unknown[];
  enclosure?: { url?: string; type?: string };
  mediaContent?: MediaNode[];
  mediaThumbnail?: MediaNode[];
  contentEncoded?: string;
  // An event's own day, time and place, where the feed gives them fields of their own.
  /** Bibliocommons (library calendars): "2026-12-13T13:00", the branch's own clock */
  bcStart?: string;
  bcEnd?: string;
  bcCancelled?: string;
  bcVirtual?: string;
  bcLocation?: Record<string, string[] | undefined>;
  /** CivicPlus (city calendars): " December 15, 2026 " and "07:00 PM - 09:00 PM" */
  cpDates?: string;
  cpTimes?: string;
};

const parser: Parser<object, FeedItem> = new Parser({
  customFields: {
    item: [
      ["media:content", "mediaContent", { keepArray: true }],
      ["media:thumbnail", "mediaThumbnail", { keepArray: true }],
      ["content:encoded", "contentEncoded"],
      ["bc:start_date_local", "bcStart"],
      ["bc:end_date_local", "bcEnd"],
      ["bc:is_cancelled", "bcCancelled"],
      ["bc:is_virtual", "bcVirtual"],
      ["bc:location", "bcLocation"],
      ["calendarEvent:EventDates", "cpDates"],
      ["calendarEvent:EventTimes", "cpTimes"],
    ],
  },
});

const TRACKING_PARAM = /^(utm_|fbclid$|gclid$|mc_cid$|mc_eid$|ref$|ref_src$|cmp$|cmpid$|ito$|igshid$|_hsenc$|_hsmi$|at_medium$|at_campaign$|ns_campaign$|ns_mchannel$|source$)/i;

export function canonicalizeUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    u.hash = "";
    for (const key of [...u.searchParams.keys()]) {
      if (TRACKING_PARAM.test(key)) u.searchParams.delete(key);
    }
    u.hostname = u.hostname.toLowerCase();
    let out = u.toString();
    if (out.endsWith("?")) out = out.slice(0, -1);
    return out;
  } catch {
    return null;
  }
}

export function idForUrl(canonicalUrl: string): string {
  return createHash("sha1").update(canonicalUrl).digest("hex").slice(0, 12);
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  hellip: "...",
  mdash: ", ",
  ndash: "-",
  lsquo: "'",
  rsquo: "'",
  ldquo: '"',
  rdquo: '"',
};

export function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m);
}

export function stripHtml(html: string): string {
  return decodeEntities(
    html
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}

/** WordPress feeds append "The post X appeared first on Y." and a "[...]" marker. */
function stripBoilerplate(s: string): string {
  return s
    .replace(/\s*The post .{0,300}? appeared first on .{0,80}?\.?\s*$/i, "")
    .replace(/\s*\[(?:\u2026|\.\.\.)\]\s*$/, "...")
    .trim();
}

function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd() + "...";
}

/** WordPress feeds often hand out a tiny crop like image-150x150.jpg. Ask for the original. */
function upscaleWordPressThumb(url: string): string {
  return url.replace(/(\/wp-content\/uploads\/[^?]+?)-\d{2,4}x\d{2,4}(\.(?:jpe?g|png|webp))(\?.*)?$/i, "$1$2");
}

/** Phys.org and Medical Xpress feeds link a small thumbnail; the same file exists at 800px. */
function upscaleScienceXThumb(url: string): string {
  return url.replace(/(b-cdn\.net\/csz\/news\/)tmb\//i, "$1800a/");
}

/** UN News feeds link a 560x340 crop; its media server also serves the same photo at 1170x530. */
function upscaleUnNewsThumb(url: string): string {
  return url.replace(/(entermediadb\.net\/.+\/)image560x340cropped(\.jpe?g)$/i, "$1image1170x530cropped$2");
}

function cleanImageUrl(raw: string | undefined, base: string): string | undefined {
  if (!raw) return undefined;
  try {
    const u = new URL(decodeEntities(raw.trim()), base);
    if (u.protocol === "http:") u.protocol = "https:";
    if (u.protocol !== "https:") return undefined;
    if (/\.(svg|gif)(\?|$)/i.test(u.pathname)) return undefined;
    if (/gravatar\.com|feedburner|pixel|\/emoji\/|1x1|spacer/i.test(u.toString())) return undefined;
    return upscaleUnNewsThumb(upscaleScienceXThumb(upscaleWordPressThumb(u.toString())));
  } catch {
    return undefined;
  }
}

function pickImage(item: FeedItem, base: string): string | undefined {
  // 1. media:content (largest image wins)
  const media = (item.mediaContent ?? [])
    .map((m) => m.$)
    .filter((a): a is NonNullable<MediaNode["$"]> => Boolean(a?.url))
    .filter((a) => !a.medium || a.medium === "image")
    .filter((a) => !a.type || a.type.startsWith("image/"))
    .sort((a, b) => Number(b.width ?? 0) - Number(a.width ?? 0));
  for (const m of media) {
    const url = cleanImageUrl(m.url, base);
    if (url) return url;
  }
  // 2. media:thumbnail
  for (const t of item.mediaThumbnail ?? []) {
    const url = cleanImageUrl(t.$?.url, base);
    if (url) return url;
  }
  // 3. image enclosure
  if (item.enclosure?.url && (!item.enclosure.type || item.enclosure.type.startsWith("image/"))) {
    const url = cleanImageUrl(item.enclosure.url, base);
    if (url) return url;
  }
  // 4. first <img> in content:encoded (or the description HTML)
  const html = item.contentEncoded ?? item.content ?? "";
  const match = html.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (match) {
    const url = cleanImageUrl(match[1], base);
    if (url) return url;
  }
  return undefined;
}

function categoriesOf(item: FeedItem): string[] {
  const out: string[] = [];
  for (const c of item.categories ?? []) {
    if (typeof c === "string") out.push(c);
    else if (c && typeof c === "object") {
      const o = c as { _?: unknown; $?: { term?: unknown } };
      if (typeof o._ === "string") out.push(o._);
      else if (typeof o.$?.term === "string") out.push(o.$.term);
    }
  }
  return out.map((c) => stripHtml(c)).filter(Boolean);
}

const PACIFIC_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" });
const pacificDay = (d: Date) => PACIFIC_DAY.format(d);

const MONTH_NAMES = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const two = (n: number) => String(n).padStart(2, "0");

/** "07:00 PM" as minutes after midnight. */
function clockOf(text: string): number | null {
  const m = /(\d{1,2}):(\d{2})\s*([AP])M/i.exec(text);
  if (!m) return null;
  const hour = Number(m[1]);
  if (hour < 1 || hour > 12) return null;
  return ((hour % 12) + (m[3].toUpperCase() === "P" ? 12 : 0)) * 60 + Number(m[2]);
}

/**
 * The event's own day, time and place from a feed that gives them fields of their own. Null
 * when the item has none, or says it is cancelled or online only. `skip` marks the second case.
 */
export function eventFromFields(item: FeedItem): { event: NonNullable<RawItem["event"]> } | { skip: true } | null {
  // Library calendars (Bibliocommons): a local start and end, and the branch with its address.
  const bc = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(item.bcStart ?? "");
  if (bc) {
    if (item.bcCancelled === "true" || item.bcVirtual === "true") return { skip: true };
    const end = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(item.bcEnd ?? "");
    const startMin = Number(bc[2]) * 60 + Number(bc[3]);
    const endMin = end && end[1] === bc[1] ? Number(end[2]) * 60 + Number(end[3]) : null;
    const loc = item.bcLocation;
    const one = (key: string) => (loc?.[key]?.[0] ?? "").toString().trim();
    const street = [one("bc:number"), one("bc:street")].filter(Boolean).join(" ");
    // "Dublin" is the Dublin Library; a branch already called a library keeps its name. The state is said the short way, as addresses are.
    const branch = /library/i.test(one("bc:name")) ? one("bc:name") : `${one("bc:name")} Library`;
    const state = /^california$/i.test(one("bc:state")) ? "CA" : one("bc:state");
    const place = loc && one("bc:name") ? [branch, street, one("bc:city"), state].filter(Boolean).join(", ") : null;
    return { event: { date: bc[1], startMin, endMin: endMin !== null && endMin > startMin ? endMin : null, location: place } };
  }
  // City calendars (CivicPlus): the day in words, the hours as a range, the place in the description.
  const cp = /([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})/.exec(item.cpDates ?? "");
  if (cp) {
    const month = MONTH_NAMES.indexOf(cp[1].toLowerCase());
    if (month < 0) return null;
    const [from, to] = (item.cpTimes ?? "").split(/\s+-\s+/);
    const startMin = from ? clockOf(from) : null;
    let endMin = to ? clockOf(to) : null;
    // "11:59 PM" is how these calendars write "no end given".
    if (endMin === 23 * 60 + 59 || (startMin !== null && endMin !== null && endMin <= startMin)) endMin = null;
    const where = /Location:\s*(?:<\/strong>)?\s*([\s\S]*)$/i.exec(item.content ?? "")?.[1];
    const location = where
      ? where
          .split(/<br\s*\/?>/i)
          .map((part) => stripHtml(part))
          .filter(Boolean)
          .slice(0, 3)
          .join(", ")
          .replace(/\s+\d{5}(-\d{4})?$/, "") || null
      : null;
    return { event: { date: `${cp[3]}-${two(month + 1)}-${two(Number(cp[2]))}`, startMin: startMin === 0 ? null : startMin, endMin, location } };
  }
  return null;
}

export async function parseFeed(xml: string, source: Source): Promise<RawItem[]> {
  const feed = await parser.parseString(xml);
  const items: RawItem[] = [];
  for (const item of feed.items ?? []) {
    const link = item.link ?? (item.guid?.startsWith("http") ? item.guid : undefined);
    if (!link || !item.title) continue;
    const url = canonicalizeUrl(link);
    if (!url) continue;

    const title = stripHtml(item.title);
    // "Written from the feed's description only": prefer the short description,
    // fall back to the start of the feed's content only when there is none.
    const descSource =
      item.contentSnippet || item.summary || item.content || item.contentEncoded || "";
    const description = truncate(stripBoilerplate(stripHtml(descSource)), 600);

    const dateRaw = item.isoDate ?? item.pubDate;
    const date = dateRaw ? new Date(dateRaw) : null;
    const publishedAt = date && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
    // A feed that dates each item with the day the event is on: that day is the event's date.
    let eventDay = source.dates === "pubdate" && publishedAt ? pacificDay(new Date(publishedAt)) : null;
    if (source.dates === "pubdate" && !eventDay) continue;
    // A feed with event fields of its own: the day, the hours and the place come from those.
    let own: NonNullable<RawItem["event"]> | null = null;
    if (source.dates === "fields") {
      const got = eventFromFields(item);
      if (!got || "skip" in got) continue;
      own = got.event;
      eventDay = own.date;
    }

    items.push({
      // The same listing comes back each day it runs, so the day is part of its id.
      id: eventDay ? idForUrl(`${url}|${eventDay}`) : idForUrl(url),
      title,
      url,
      sourceId: source.id,
      sourceName: source.name,
      rssCategories: categoriesOf(item),
      publishedAt,
      description,
      imageUrl: pickImage(item, url),
      ...(own ? { event: own } : eventDay ? { event: { date: eventDay, startMin: null, endMin: null, location: null } } : {}),
    });
  }
  // Newest first, capped so one chatty feed cannot flood the run. A feed that dates its own events is
  // taken soonest first instead, so the cap keeps what is about to happen.
  if (source.dates === "fields") items.sort((a, b) => (a.event?.date ?? "").localeCompare(b.event?.date ?? ""));
  else items.sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
  return items.slice(0, source.maxItems ?? MAX_ITEMS_PER_FEED);
}
