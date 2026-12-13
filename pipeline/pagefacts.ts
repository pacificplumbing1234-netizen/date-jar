// What an event's own page says about its time and price.
//
// The feeds often leave both out ("12/11/2026 - Real comedians, one stage"),
// while the page the listing links to states them. Two things are read, in
// this order, and nothing else:
//
// 1. The page's structured event data (schema.org JSON-LD), which publishers
//    put there for machines: a start, an end, and what a ticket costs.
// 2. A plainly labelled line in the page's own words: "Time: 8:00 PM",
//    "Price: $25".
//
// From the structured data also comes where it is (venue, street address, and
// a map point when the page publishes one), whether tickets are being sold,
// and whether it is still on: cancelled, postponed, moved online or sold out.
//
// Anything not stated one of those two ways stays unknown, and the card keeps
// saying "check the listing". Nothing here guesses. Pure: no network, so it
// can be tested against saved page shapes.
import { pacific } from "../lib/picker/time";

export interface Span {
  /** minutes after midnight, Pacific */
  startMin: number;
  /** null when the page gave no end; past 1440 when it ends after midnight */
  endMin: number | null;
}

export interface PageFacts {
  /** a start (and end) the page gives for a particular day, keyed YYYY-MM-DD */
  times: Record<string, Span>;
  /** a time the page gives with no day of its own ("Time: 8:00 PM"): it holds for each day of the event */
  anyDay: Span | null;
  /** per person, in dollars. `free` only when every price the page gives is zero, or it says so outright. */
  price: { free: boolean; min: number; max: number } | null;
  /** the page's own words where it gives no number ("Make a purchase inside the store."), or the catch on a free one ("Free with registration") */
  priceNote: string | null;
  /** where it is, as the page's structured data gives it. A map point only when the page publishes a precise one. */
  place: { venue: string | null; address: string | null; city: string | null; lat: number | null; lng: number | null } | null;
  /** "on" unless the page says otherwise */
  status: "on" | "cancelled" | "postponed" | "online" | "sold-out";
  /** tickets are being sold or a sign-up is asked for: worth doing ahead */
  ticketed: boolean;
  /** the page says few tickets are left */
  limited: boolean;
}

const EMPTY: PageFacts = { times: {}, anyDay: null, price: null, priceNote: null, place: null, status: "on", ticketed: false, limited: false };

// Dashes are written as character codes on purpose: this repo keeps the characters themselves out of its files.
const DASHES = [0x2010, 0x2011, 0x2012, 0x2013, 0x2014, 0x2015].map((c) => String.fromCharCode(c)).join("");
const CLOCK = "(\\d{1,2})(?::(\\d{2}))?\\s*([ap])\\.?m\\b\\.?";
const CLOCK_RE = new RegExp(CLOCK, "i");
const RANGE_RE = new RegExp(`${CLOCK}(?:\\s*(?:to|until|[-${DASHES}])\\s*${CLOCK})?`, "i");

function clockMinutes(h: string, m: string | undefined, ap: string): number | null {
  const hour = Number(h);
  const min = m ? Number(m) : 0;
  if (hour < 1 || hour > 12 || min > 59) return null;
  return ((hour % 12) + (ap.toLowerCase() === "p" ? 12 : 0)) * 60 + min;
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** One day an event is on, as its own page states it. `startMin` is null when the page gives the day only. */
export interface PageDate {
  date: string;
  startMin: number | null;
  endMin: number | null;
}

/**
 * The days an event's own page says it is on, for a feed that lists events without dates (Blake,
 * 2026-12-13: "do everything in your power that is free and allowed to find events"). Read the same
 * two ways as every other fact from a page, and nothing else: the page's structured event data
 * (schema.org startDate), or a plainly labelled line ("Date: December 16, 2026", "Showtimes
 * December 16, 2026 ... 7:30pm"). A page that states neither gives nothing, and the item is dropped.
 */
export function pageDates(html: string): PageDate[] {
  const out = new Map<string, PageDate>();
  for (const node of eventNodes(html)) {
    const start = stamp(node.startDate);
    if (!start) continue;
    const end = stamp(node.endDate);
    // Midnight is how "date only" is written with a time.
    const startMin = start.minutes === 0 || start.minutes === null ? null : start.minutes;
    let endMin = startMin !== null && end && end.minutes !== null && end.ymd === start.ymd && end.minutes > startMin ? end.minutes : null;
    if (endMin !== null && startMin !== null && endMin - startMin > 14 * 60) endMin = null;
    if (!out.has(start.ymd)) out.set(start.ymd, { date: start.ymd, startMin, endMin });
  }
  if (out.size > 0) return [...out.values()].sort((a, b) => a.date.localeCompare(b.date));
  // A labelled line in the page's own words.
  const text = visibleText(html);
  const labelled = /\b(?:Date|Dates|When|Event date|Showtimes?)\s*:?\s+(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,?\s+)?(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),?\s+(\d{4})([^|]{0,80})/gi;
  for (const m of text.matchAll(labelled)) {
    const month = MONTHS.indexOf(m[1].toLowerCase()) + 1;
    const day = Number(m[2]);
    if (day < 1 || day > 31) continue;
    const date = `${m[3]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const span = parseTimeText(m[4] ?? "");
    if (!out.has(date)) out.set(date, { date, startMin: span?.startMin ?? null, endMin: span?.endMin ?? null });
  }
  return [...out.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** "8:00 PM", "6:00 PM to 9:00 PM", "7pm (doors at 6)": the first clock time, and a second one when it is given as the end. */
export function parseTimeText(text: string): Span | null {
  const m = RANGE_RE.exec(text);
  if (!m) return null;
  const startMin = clockMinutes(m[1], m[2], m[3]);
  if (startMin === null) return null;
  let endMin = m[4] ? clockMinutes(m[4], m[5], m[6]) : null;
  if (endMin !== null && endMin <= startMin) endMin += 1440; // "9pm to 1am"
  if (endMin !== null && endMin - startMin > 14 * 60) endMin = null; // not a believable length for one event
  return { startMin, endMin };
}

/** "$25", "$10 to $20", "Free": numbers only when the page gives numbers. */
export function parsePriceText(text: string): PageFacts["price"] {
  const head = text.slice(0, 70);
  const amounts = [...head.matchAll(/\$\s?(\d{1,4}(?:\.\d{1,2})?)/g)].map((m) => Number(m[1])).filter((n) => n >= 0 && n <= 2000);
  if (amounts.length > 0) {
    const min = Math.min(...amounts);
    const max = Math.max(...amounts);
    return { free: max === 0, min, max };
  }
  if (/^\s*(free|no charge|no cover)\b/i.test(head)) return { free: true, min: 0, max: 0 };
  return null;
}

// ---- structured data -------------------------------------------------------------------

/** An ISO-like stamp to a Pacific day and clock time. Without an offset it is already the venue's wall clock. */
function stamp(raw: unknown): { ymd: string; minutes: number | null } | null {
  if (typeof raw !== "string") return null;
  // Some pages write dates unpadded ("2027-9-5T08:00-8:00"): pad them before reading.
  const value = raw.trim().replace(/^(\d{4})-(\d{1,2})-(\d{1,2})/, (_, y, m, d) => `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`).replace(/([+-])(\d):(\d{2})$/, "$10$2:$3");
  if (!/^\d{4}-\d{2}-\d{2}/.test(value)) return null;
  const ymd = value.slice(0, 10);
  const clock = /T(\d{2}):(\d{2})/.exec(value);
  if (!clock) return { ymd, minutes: null };
  if (/(Z|[+-]\d{2}:?\d{2})$/.test(value)) {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return null;
    const p = pacific(d);
    // A Pacific offset from the wrong season (-08:00 on a summer date, -07:00 on a winter one) is the
    // publisher writing its own clock with a fixed offset: the clock as written is what it means.
    const wall = Number(clock[1]) * 60 + Number(clock[2]);
    if (/-0?[78]:?00$/.test(value) && p.ymd === ymd && Math.abs(p.minutes - wall) === 60) return { ymd, minutes: wall };
    return { ymd: p.ymd, minutes: p.minutes };
  }
  return { ymd, minutes: Number(clock[1]) * 60 + Number(clock[2]) };
}

const isEvent = (node: Record<string, unknown>) => [node["@type"]].flat().some((t) => typeof t === "string" && /Event$/.test(t) && t !== "EventSeries");

function eventNodes(html: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const walk = (node: unknown, depth: number) => {
    if (!node || typeof node !== "object" || depth > 6) return;
    if (Array.isArray(node)) return node.forEach((n) => walk(n, depth + 1));
    const obj = node as Record<string, unknown>;
    if (isEvent(obj)) out.push(obj);
    // Events nest under @graph, subEvent and the like, never under an offer or a place.
    for (const key of ["@graph", "subEvent", "subEvents", "event", "events", "mainEntity", "mainEntityOfPage", "itemListElement", "item"]) walk(obj[key], depth + 1);
  };
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      walk(JSON.parse(m[1].trim()), 0);
    } catch {
      // not valid JSON: skip it, as a search engine would
    }
  }
  return out;
}

function offerPrices(offers: unknown): number[] {
  const out: number[] = [];
  for (const o of [offers].flat()) {
    if (!o || typeof o !== "object") continue;
    const offer = o as Record<string, unknown>;
    const currency = offer.priceCurrency;
    if (typeof currency === "string" && currency.toUpperCase() !== "USD") continue;
    for (const key of ["price", "lowPrice", "highPrice"]) {
      const raw = offer[key];
      const n = typeof raw === "number" ? raw : typeof raw === "string" && /^\$?\d+(\.\d+)?$/.test(raw.trim()) ? Number(raw.trim().replace("$", "")) : NaN;
      if (Number.isFinite(n) && n >= 0 && n <= 2000) out.push(n);
    }
  }
  return out;
}

const ENTITIES: Record<string, string> = { amp: "&", nbsp: " ", quot: '"', apos: "'", lt: "<", gt: ">", "#36": "$", "#036": "$", "#39": "'", "#8217": "'", "#8211": "-", "#8212": "-" };
const decode = (text: string) => text.replace(/&(#?\w+);/g, (whole, name: string) => ENTITIES[name.toLowerCase()] ?? whole);

/** California, roughly. A point outside is a mistake on the page, not a venue. The event's own area is the tighter test (enrich.ts). */
const inRange = (lat: number, lng: number) => lat > 32.3 && lat < 42.1 && lng > -124.6 && lng < -114.0;
const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : NaN);
/** A short piece of text from structured data, with any HTML entities a careless page left in it turned back into characters. */
function words(v: unknown, max = 120): string | null {
  if (typeof v !== "string") return null;
  const t = decode(v).replace(/\s+/g, " ").trim();
  return t.length > 1 && t.length <= max ? t : null;
}

/** A schema.org location: a venue name, a street address, and a map point when it is a precise one. */
function placeOf(location: unknown): PageFacts["place"] {
  const loc = [location].flat().find((l) => l && typeof l === "object") as Record<string, unknown> | undefined;
  if (!loc || [loc["@type"]].flat().includes("VirtualLocation")) return null;
  const a = loc.address;
  let address: string | null = null;
  let city: string | null = null;
  // "1951 Embarcadero, Oakland, CA 94606, USA" reads better, and maps the same, as "1951 Embarcadero, Oakland".
  const trim = (v: string) =>
    v
      .replace(/\s+/g, " ")
      .trim()
      .replace(/,?\s*(USA?|United States)\.?$/i, "")
      .replace(/,?\s*(CA|California)\.?(,?\s*\d{5}(-\d{4})?)?$/i, "");
  if (typeof a === "string") address = words(trim(a));
  else if (a && typeof a === "object") {
    const pa = a as Record<string, unknown>;
    city = words(pa.addressLocality, 60);
    const street = words(typeof pa.streetAddress === "string" ? trim(pa.streetAddress) : null);
    // Some pages put the town in the street line already: it is said once.
    address = street ? (city && !street.toLowerCase().includes(city.toLowerCase()) ? `${street}, ${city}` : street) : null;
  }
  const geo = (loc.geo && typeof loc.geo === "object" ? loc.geo : loc) as Record<string, unknown>;
  const lat = num(geo.latitude);
  const lng = num(geo.longitude);
  // A whole number is a rounding mistake, not a location (one site publishes "37").
  const precise = Number.isFinite(lat) && Number.isFinite(lng) && inRange(lat, lng) && !Number.isInteger(lat) && !Number.isInteger(lng);
  const venue = words(loc.name);
  if (!venue && !address && !precise) return null;
  return { venue, address, city, lat: precise ? lat : null, lng: precise ? lng : null };
}

const tail = (v: unknown) => (typeof v === "string" ? v.split(/[/#]/).pop()! : "");

// ---- the page's own words --------------------------------------------------------------

/** What a person would read on the page, on one line. */
export function visibleText(html: string): string {
  return html
    .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#?\w+);/g, (whole, name: string) => ENTITIES[name.toLowerCase()] ?? " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The words right after each place a label appears, up to the next label or a short way on. */
function after(text: string, label: RegExp): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(label)) {
    const rest = text.slice(m.index + m[0].length, m.index + m[0].length + 110);
    // Stop at the next "Word:" label, so "Time: 8:00 PM Price: $25" gives each its own words.
    const next = /\s[A-Z][A-Za-z]{2,14}:\s/.exec(rest);
    out.push((next ? rest.slice(0, next.index) : rest).trim());
  }
  return out;
}

/** A sentence about paying, in the page's words: worth keeping when the page gives no number. */
const ABOUT_PAYING = /\b(free|purchase|tickets?|ticketed|donations?|pay|cover|admission|registration|rsvp)\b/i;

export function factsFromHtml(html: string): PageFacts {
  const facts: PageFacts = { ...EMPTY, times: {} };

  // 1. Structured data.
  const prices: number[] = [];
  let saysFree = false;
  for (const node of eventNodes(html)) {
    const start = stamp(node.startDate);
    // Midnight is how "date only" is written with a time, not a show that starts at 12am.
    if (start && start.minutes !== null && start.minutes !== 0 && !facts.times[start.ymd]) {
      const end = stamp(node.endDate);
      let endMin: number | null = null;
      if (end && end.minutes !== null) {
        endMin = end.minutes + (end.ymd > start.ymd ? 1440 : 0);
        if (endMin <= start.minutes || endMin - start.minutes > 14 * 60) endMin = null;
      }
      facts.times[start.ymd] = { startMin: start.minutes, endMin };
    }
    prices.push(...offerPrices(node.offers));
    if (node.isAccessibleForFree === true || node.isAccessibleForFree === "true") saysFree = true;
    facts.place ??= placeOf(node.location);

    // Is it still on, and are tickets being sold?
    const status = tail(node.eventStatus);
    if (/Cancel/i.test(status)) facts.status = "cancelled";
    else if (/Postponed|Rescheduled/i.test(status) && facts.status === "on") facts.status = "postponed";
    else if ((/MovedOnline/i.test(status) || /^Online/i.test(tail(node.eventAttendanceMode))) && facts.status === "on") facts.status = "online";
    const stock = [node.offers].flat().map((o) => (o && typeof o === "object" ? tail((o as Record<string, unknown>).availability) : "")).filter(Boolean);
    if (stock.length > 0) {
      if (stock.every((x) => /SoldOut|Discontinued/i.test(x)) && facts.status === "on") facts.status = "sold-out";
      if (stock.some((x) => /InStock|Limited|PreOrder|PreSale|OnlineOnly/i.test(x))) facts.ticketed = true;
      if (stock.some((x) => /Limited/i.test(x))) facts.limited = true;
    }
  }
  if (prices.length > 0) facts.price = { free: Math.max(...prices) === 0, min: Math.min(...prices), max: Math.max(...prices) };
  else if (saysFree) facts.price = { free: true, min: 0, max: 0 };

  // 2. A plainly labelled line.
  const text = visibleText(html);
  const timeWords = after(text, /\b(?:Start time|Time)\s*:\s*/g).find((w) => CLOCK_RE.test(w.slice(0, 12)));
  if (timeWords) facts.anyDay = parseTimeText(timeWords);
  // The event's own details sit together ("Date: ... Time: ... Cost: ..."). A price label far from them belongs
  // to something else on the page (a sidebar of other events), so only the details block is read. A page with
  // no such block gets its first price label and no other.
  const anchor = text.search(/\b(?:Date|Time|Dates)\s*:\s/);
  const block = anchor >= 0 ? text.slice(Math.max(0, anchor - 200), anchor + 520) : text;
  const priceWords = after(block, /\b(?:Price|Admission|Cost|Tickets?)\s*:\s*/g).slice(0, anchor >= 0 ? 4 : 1);
  // "FREE* *Free with registration": the catch on a free event, in the page's words. Only where the line ends
  // there (the next label follows it), so a venue name running on after it is never taken for part of it.
  const catchLine = after(text, /\bCost\s*:\s*/g)
    .slice(0, 3)
    .map((w) => /^free\*\s*\*\s*([A-Za-z][^*|:]{6,70})$/i.exec(w))
    .find(Boolean);
  const signUp = /\b(registration|register|rsvp|reserve|reservation)\b/i;
  if (priceWords.some((w) => signUp.test(w.slice(0, 90))) || (catchLine && signUp.test(catchLine[1]))) facts.ticketed = true;
  if (!facts.price) {
    // A page can label it more than once ("Price: 21+ event" then "Tickets: $28 each"): the first that gives a number wins.
    for (const words of priceWords) {
      facts.price = parsePriceText(words);
      if (facts.price) break;
    }
    // No number anywhere, but a short sentence about paying: keep the page's words.
    if (!facts.price && !facts.priceNote) {
      for (const words of priceWords) {
        const sentence = /^[A-Z][^.!?]{8,78}[.!]/.exec(words);
        if (sentence && ABOUT_PAYING.test(sentence[0])) {
          facts.priceNote = sentence[0];
          break;
        }
      }
    }
  }
  if (catchLine && facts.price?.free) facts.priceNote = catchLine[1].trim().replace(/^./, (c) => c.toUpperCase());
  return facts;
}
