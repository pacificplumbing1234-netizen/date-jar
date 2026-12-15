// Turns the catalog into the ideas that are actually possible for a given day
// and stretch of time. Only the hard filters live here (PLAN.md section 8):
// wrong day or time, already over, closed, marked never, done recently. The
// filters the two of us choose (distance, budget, vibe) are applied in pick.ts
// because those can loosen; these never do.
import type {
  Annual,
  Catalog,
  EventCost,
  Kind,
  Recurring,
  RuleCost,
  Spot,
  TimeOfDay,
} from "../schema";
import { trailLine } from "../format";
import { estimateDrive, kmBetween, regionOf, type Drive, type Point } from "./geo";
import { openSpans, type OpenSpan } from "./hours";
import {
  addDays,
  daysBetween,
  formatClock,
  isoToPacific,
  isYmd,
  monthDay,
  monthOf,
  pacific,
  parseClock,
  seasonOf,
  weekdayName,
  weekdayOf,
} from "./time";
import { sunFor } from "./weather";
import type {
  Candidate,
  CostBreakdown,
  DateEntry,
  DayWindow,
  Env,
  Filters,
  Settings,
} from "./types";

// ---- which days and hours are we looking at ---------------------------------

const DAY_START = 5 * 60; // early enough for a sunrise
const DAY_END = 23 * 60;
const NOON = 12 * 60;
const FIVE_PM = 17 * 60;

/** Every whole day from today on, for the What's on list: no filters, just what is left of today and all of the days after. */
export function wholeDays(env: Env, span: number): DayWindow[] {
  const now = pacific(env.now);
  const out: DayWindow[] = [];
  for (let i = 0; i < span; i++) {
    const startMin = i === 0 ? Math.max(DAY_START, now.minutes) : DAY_START;
    if (DAY_END - startMin < 30) continue;
    out.push({ ymd: addDays(now.ymd, i), startMin, endMin: DAY_END, allDay: true });
  }
  return out;
}

/**
 * The stretch of each day the filters point at. "Tonight" means this evening;
 * everything else is the whole day unless a time of day was picked. Evening
 * starts an hour before sunset in winter so sunset spots still count.
 */
export function windowsFor(filters: Filters, env: Env, keepDates: string[] = []): DayWindow[] {
  const now = pacific(env.now);
  let dates: string[];
  switch (filters.when) {
    case "tonight":
      dates = [now.ymd];
      break;
    case "tomorrow":
      dates = [addDays(now.ymd, 1)];
      break;
    case "weekend": {
      // Saturday and Sunday coming up, or what is left of them.
      const untilSat = (6 - now.weekday + 7) % 7;
      dates = now.weekday === 0 ? [now.ymd] : [addDays(now.ymd, untilSat), addDays(now.ymd, untilSat + 1)];
      break;
    }
    case "date":
      dates = [filters.date && isYmd(filters.date) && filters.date >= now.ymd ? filters.date : now.ymd];
      break;
  }
  for (const d of keepDates) if (!dates.includes(d)) dates.push(d);
  dates.sort();

  const part = filters.timeOfDay === "auto" ? (filters.when === "tonight" ? "evening" : "all") : filters.timeOfDay;

  const out: DayWindow[] = [];
  for (const ymd of dates) {
    // A day kept from before the search widened keeps its own default (tonight stays an evening).
    const p = filters.timeOfDay === "auto" && ymd === now.ymd && keepDates.includes(ymd) && filters.when !== "tonight" ? "evening" : part;
    const sun = sunFor(ymd, env.forecast);
    let startMin = DAY_START;
    let endMin = DAY_END;
    if (p === "morning") endMin = NOON;
    else if (p === "afternoon") {
      startMin = NOON;
      endMin = FIVE_PM;
    } else if (p === "evening") startMin = Math.min(FIVE_PM, sun.sunsetMin - 60);
    if (ymd === now.ymd) startMin = Math.max(startMin, now.minutes);
    if (endMin - startMin < 30) continue; // too late in the day for this window
    out.push({ ymd, startMin, endMin, allDay: p === "all", evening: p === "evening" });
  }
  return out;
}

// ---- recurring and annual rules --------------------------------------------

function inSeason(ymd: string, start?: string | null, end?: string | null): boolean {
  if (!start || !end) return true;
  const md = ymd.slice(5);
  return start <= end ? md >= start && md <= end : md >= start || md <= end;
}

export function recurringOccursOn(rule: Recurring, ymd: string): boolean {
  if (rule.status !== "active") return false;
  if (rule.monthsOff.includes(monthOf(ymd))) return false;
  if (!inSeason(ymd, rule.seasonStart, rule.seasonEnd)) return false;
  if (rule.exceptions.includes(ymd)) return false;
  if (weekdayOf(ymd) !== rule.pattern.weekday) return false;
  if (rule.pattern.type === "weekly") return true;
  if (rule.pattern.nth === -1) return monthOf(addDays(ymd, 7)) !== monthOf(ymd);
  return Math.ceil(Number(ymd.slice(8, 10)) / 7) === rule.pattern.nth;
}

export function annualRunsOn(rule: Annual, ymd: string): boolean {
  if (rule.status !== "active" || !rule.nextDates) return false;
  const end = rule.nextDates.end ?? rule.nextDates.start;
  if (ymd < rule.nextDates.start || ymd > end) return false;
  if (rule.daysOfWeek?.length && !rule.daysOfWeek.includes(weekdayOf(ymd))) return false;
  return !rule.exceptions.includes(ymd);
}

const MUSIC = new Set(["live-music", "live-music-free"]);

const hostOf = (url: string | null): string | null => {
  try {
    return url ? new URL(url).host.replace(/^www\./, "") : null;
  } catch {
    return null;
  }
};

/**
 * A venue's own calendar often names who is on at a regular night ("Scott Foster Combo" at the
 * bookshop's Sunday jazz). Both are the same evening, so that day keeps the listing, which says
 * more, and the regular steps aside: the same sort of thing, at the same place, within half an hour.
 */
export function withoutDoubles(all: Candidate[]): Candidate[] {
  const listed = all.filter((c) => c.type === "event" && c.startMin !== null);
  if (listed.length === 0) return all;
  return all.filter(
    (c) =>
      c.type !== "recurring" ||
      c.startMin === null ||
      !listed.some(
        (e) =>
          e.date === c.date &&
          Math.abs(e.startMin! - c.startMin!) <= 30 &&
          (e.kind.id === c.kind.id || (MUSIC.has(e.kind.id) && MUSIC.has(c.kind.id))) &&
          ((hostOf(e.url) !== null && hostOf(e.url) === hostOf(c.url)) ||
            Boolean(e.place?.point && !e.place.approximate && c.place?.point && kmBetween(e.place.point, c.place.point) <= 0.15)),
      ),
  );
}

// ---- does it fit the window -------------------------------------------------

const TAG_RANGES: Record<TimeOfDay, [number, number]> = {
  morning: [7 * 60, 11 * 60],
  midday: [11 * 60, 14 * 60],
  afternoon: [14 * 60, 17 * 60],
  evening: [17 * 60, 21 * 60],
  night: [21 * 60, 24 * 60 - 1],
};

function overlap(a0: number, a1: number, b0: number, b1: number): number {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

function roundUp(minutes: number, step: number): number {
  return Math.ceil(minutes / step) * step;
}

/** When each part of the day usually gets going, for the calendar entry. */
const USUAL_START: Record<TimeOfDay, number> = {
  morning: 10 * 60,
  midday: 12 * 60,
  afternoon: 14 * 60 + 30,
  evening: 18 * 60,
  night: 21 * 60,
};

interface Fit {
  /** the open stretch the visit falls in, when the place's hours are known */
  open?: OpenSpan;
  suggestedStart: number;
  /** the part of the day it is suggested for, when it has no clock time of its own */
  part: TimeOfDay | null;
  timeNote: string | null;
}

/** Places and home dates: anything without a clock time of its own. */
function fitOpenEnded(
  kind: Kind,
  it: { bestTime?: string | null; setting: string; minutes: number },
  w: DayWindow,
  sun: { sunriseMin: number; sunsetMin: number },
  earliest: number,
): Fit | null {
  const s = Math.max(w.startMin, earliest);
  const e = w.endMin;
  if (e - s < 30) return null;

  if (kind.id === "sunset-spot") {
    const arriveBy = sun.sunsetMin - 30;
    if (s > arriveBy + 10 || e < sun.sunsetMin) return null;
    return {
      suggestedStart: arriveBy,
      part: null,
      timeNote: `Get there by ${formatClock(arriveBy)}. Sunset is ${formatClock(sun.sunsetMin)}.`,
    };
  }
  if (kind.id === "sunrise-spot") {
    const arriveBy = sun.sunriseMin - 20;
    if (s > arriveBy || e < sun.sunriseMin + 20) return null;
    return {
      suggestedStart: arriveBy,
      part: null,
      timeNote: `Get there by ${formatClock(arriveBy)}. Sunrise is ${formatClock(sun.sunriseMin)}.`,
    };
  }
  if (kind.id === "stargazing") {
    const dark = sun.sunsetMin + 60;
    if (overlap(s, e, dark, TAG_RANGES.night[1]) < 45) return null;
    return {
      suggestedStart: roundUp(Math.max(s, dark), 15),
      part: null,
      timeNote: `Best after dark, from about ${formatClock(roundUp(dark, 15))}.`,
    };
  }

  // An evening window starts an hour before a winter sunset so sunset spots
  // count, but an afternoon-only idea in that hour would not be "tonight".
  const tags = w.evening ? kind.timesOfDay.filter((t) => t === "evening" || t === "night") : kind.timesOfDay;
  const morningOnly = it.bestTime === "morning" && (tags.includes("morning") || tags.includes("midday"));
  const ranges: { tag: TimeOfDay; r: [number, number] }[] = morningOnly
    ? [{ tag: "morning", r: [7 * 60, 13 * 60] }]
    : tags.map((tag) => ({ tag, r: TAG_RANGES[tag] }));
  // A hike or a picnic needs daylight; a night market does not.
  const daylightOnly = it.setting === "outside" && !tags.includes("evening") && !tags.includes("night");

  let total = 0;
  let main: { tag: TimeOfDay; from: number; to: number; size: number } | null = null;
  for (const { tag, r } of ranges) {
    const r0 = daylightOnly ? Math.max(r[0], sun.sunriseMin) : r[0];
    const r1 = daylightOnly ? Math.min(r[1], sun.sunsetMin) : r[1];
    const size = overlap(s, e, r0, r1);
    if (size <= 0) continue;
    total += size;
    // The part of the day to suggest: evening when it works (it is a date), else the roomiest.
    const better = !main || (tag === "evening" && size >= 45) || (main.tag !== "evening" && size > main.size);
    if (better) main = { tag, from: Math.max(s, r0), to: Math.min(e, r1), size };
  }
  // Daylight things need the light to last: the visit itself plus a half hour of slack.
  const need = daylightOnly ? Math.min(it.minutes, 75) + 30 : Math.min(it.minutes, 45);
  if (total < need || !main) return null;

  // A natural time to start within that part of the day, never earlier than we could get there.
  const usual = kind.group === "food" && main.tag === "evening" ? 18 * 60 + 30 : USUAL_START[main.tag];
  const latest = Math.max(main.from, main.to - 45);
  // Rounded to the quarter hour, but never past the latest start (a ferry whose last boat back is at 7:25).
  let start = roundUp(Math.min(Math.max(usual, main.from), latest), 15);
  if (start > latest) start = Math.max(main.from, Math.floor(latest / 15) * 15);
  return { suggestedStart: start, part: main.tag, timeNote: morningOnly ? "Best in the morning." : null };
}

/**
 * Events and rules. With a start time on the listing, be there for it. Without
 * one, fall back to when that kind of thing usually happens and flag the card
 * "check the listing for times".
 */
function fitDated(
  kind: Kind,
  it: { setting: string; minutes: number },
  startMin: number | null,
  endMin: number | null,
  w: DayWindow,
  sun: { sunriseMin: number; sunsetMin: number },
  earliest: number,
): { suggestedStart: number; endMin: number | null; timeUnknown: boolean; part: TimeOfDay | null } | null {
  if (startMin === null) {
    const open = fitOpenEnded(kind, it, w, sun, earliest);
    return open ? { suggestedStart: open.suggestedStart, endMin: null, timeUnknown: true, part: open.part } : null;
  }
  const minutes = it.minutes;
  const s = Math.max(w.startMin, earliest);
  let end = endMin ?? startMin + minutes;
  if (end <= startMin) end += 24 * 60; // runs past midnight
  if (end - startMin <= 180) {
    // A show: be there for the start.
    if (startMin < s - 10 || startMin >= w.endMin) return null;
    return { suggestedStart: startMin, endMin: end, timeUnknown: false, part: null };
  }
  // Drop in any time: needs a decent stretch left.
  if (overlap(s, w.endMin, startMin, end) < 45) return null;
  return { suggestedStart: Math.max(startMin, roundUp(s, 15)), endMin: end, timeUnknown: false, part: null };
}

// ---- cost -------------------------------------------------------------------

function eventActivity(cost: EventCost | RuleCost): [number, number] | null {
  if (cost.free === true) return [0, 0];
  if (cost.free === null) return null;
  const lo = cost.minPerPerson ?? cost.maxPerPerson;
  const hi = cost.maxPerPerson ?? cost.minPerPerson;
  if (typeof lo !== "number" || typeof hi !== "number") return null;
  return [lo * 2, Math.max(lo, hi) * 2];
}

function spotActivity(cost: Spot["costForTwo"]): [number, number] | null {
  if (cost === "free") return [0, 0];
  return cost ?? null;
}

/** Activity, plus food the kind implies, plus the bridge toll and city parking (section 8). */
export function buildCost(
  kind: Kind,
  activity: [number, number] | null,
  drive: Drive | null,
  settings: Settings,
): CostBreakdown {
  const assumed = activity ?? kind.typicalCostForTwo;
  const food = kind.extraFoodForTwo ?? null;
  const toll = drive?.crossesBay ? settings.toll : 0;
  const parking = drive && drive.to === "sf" && drive.from !== "sf" ? settings.parking : 0;
  const extra = toll + parking;
  return {
    activity,
    assumed,
    food,
    toll,
    parking,
    total: [assumed[0] + (food?.[0] ?? 0) + extra, assumed[1] + (food?.[1] ?? 0) + extra],
  };
}

// ---- history ----------------------------------------------------------------

const RECENT_DAYS = 56; // "spots we did in the last 8 weeks (unless rated Again)"

function recentRefs(history: DateEntry[], today: string): Set<string> {
  const out = new Set<string>();
  for (const h of history) {
    if (h.refType === "template" || h.rating === "again") continue;
    if (daysBetween(h.date, today) <= RECENT_DAYS) out.add(h.refId); // includes dates still planned
  }
  return out;
}

function pickIdea(kind: Kind, history: DateEntry[], rng: () => number): string | null {
  const ideas = kind.ideas ?? [];
  if (ideas.length === 0) return null;
  const used = new Set(history.filter((h) => h.kindId === kind.id).map((h) => h.title));
  const fresh = ideas.filter((i) => !used.has(`${kind.name}: ${i}`));
  const pool = fresh.length ? fresh : ideas;
  return pool[Math.floor(rng() * pool.length)] ?? null;
}

/** "Northbrae, Berkeley", but "North Berkeley" rather than "North Berkeley, Berkeley". */
export function placeLabel(city: string | null | undefined, neighborhood: string | null | undefined, wide = ""): string {
  if (neighborhood && city && !new RegExp(`\\b${city.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(neighborhood)) {
    return `${neighborhood}, ${city}`;
  }
  // `wide` is the area's own name for the whole region, for a listing that names no town at all.
  return neighborhood || city || wide;
}

function openedDaysAgo(opened: string | null | undefined, ymd: string): number | null {
  if (!opened) return null;
  const date = opened.length === 7 ? `${opened}-15` : opened;
  if (!isYmd(date)) return null;
  return Math.max(0, daysBetween(date, ymd));
}

// Zones too big to say what is "nearby" (whole cities and the widest districts) are marked
// `wide` in each area's places.json. An event placed only that roughly gets no add-on offered,
// because a dinner "nearby" could be miles from the venue.

/** Kinds where the place is a venue and the date depends on its calendar. */
const SCHEDULE_KINDS = new Set(["theater", "comedy-show", "dance", "live-music-free", "live-music"]);
/** Kinds that run on a schedule of shows, sailings or classes, so opening hours are not the question. */
const NO_HOURS_KINDS = new Set([...SCHEDULE_KINDS, "ferry-ride", "cooking-class"]);

/**
 * A place with known hours: the visit has to sit inside one open stretch.
 * A meal needs an hour before closing, anything else up to an hour and a half.
 * A sunset or sunrise spot has to be open through the moment itself.
 * When more than one stretch works (lunch and dinner), the evening wins: it is a date.
 */
function fitWhileOpen(
  kind: Kind,
  spot: Spot,
  w: DayWindow,
  sun: { sunriseMin: number; sunsetMin: number },
  earliest: number,
  spans: OpenSpan[],
): Fit | null {
  let best: Fit | null = null;
  for (const span of spans) {
    const [open, close] = span;
    let fit: Fit | null;
    if (kind.id === "sunset-spot") {
      fit = open <= sun.sunsetMin - 30 && close >= sun.sunsetMin + 15 ? fitOpenEnded(kind, spot, w, sun, earliest) : null;
    } else if (kind.id === "sunrise-spot") {
      fit = open <= sun.sunriseMin - 20 && close >= sun.sunriseMin + 20 ? fitOpenEnded(kind, spot, w, sun, earliest) : null;
    } else {
      const stay = Math.min(spot.minutes, kind.group === "food" ? 60 : 90);
      // fitOpenEnded starts no later than 45 minutes before its window ends, so
      // this end puts the latest start exactly "stay" before closing.
      const startMin = Math.max(w.startMin, open);
      const endMin = Math.min(w.endMin, close - Math.max(0, stay - 45));
      fit = endMin - startMin >= 30 ? fitOpenEnded(kind, spot, { ...w, startMin, endMin }, sun, earliest) : null;
    }
    if (!fit) continue;
    fit = { ...fit, open: span };
    if (!best || ((fit.part === "evening" || fit.part === "night") && best.part !== "evening" && best.part !== "night")) best = fit;
  }
  return best;
}

// ---- the build ----------------------------------------------------------------

export function buildCandidates(catalog: Catalog, windows: DayWindow[], env: Env): Candidate[] {
  const now = pacific(env.now);
  const kinds = new Map(catalog.kinds.map((k) => [k.id, k]));
  const places = new Map(catalog.places.map((p) => [p.id, p]));
  const never = new Set(env.nevers);
  const recent = recentRefs(env.history, now.ymd);
  const { settings, start } = env;
  const out: Candidate[] = [];

  const usable = (refId: string, kindId: string): Kind | null => {
    if (never.has(refId) || never.has(`kind:${kindId}`) || recent.has(refId)) return null;
    return kinds.get(kindId) ?? null;
  };
  // "Include San Francisco" is a choice for people across the water; from the city itself it means nothing.
  const inSf = regionOf(start) === "sf";
  const allowed = (p: Point): boolean => inSf || settings.includeSf || regionOf(p) !== "sf";

  for (const w of windows) {
    const isToday = w.ymd === now.ymd;
    const sun = sunFor(w.ymd, env.forecast);
    const season = seasonOf(w.ymd);
    const weekday = weekdayOf(w.ymd);
    const earliestAt = (drive: Drive | null) => (isToday ? now.minutes + (drive?.minutes ?? 0) : w.startMin);

    // Evergreen spots: one idea per kind the spot belongs to.
    for (const spot of catalog.spots) {
      if (spot.status !== "active") continue;
      if (spot.seasons?.length && !spot.seasons.includes(season)) continue;
      if (spot.closedDays?.includes(weekday)) continue;
      if (spot.cuisineFamily && settings.foodSkip.includes(spot.cuisineFamily)) continue; // food the two of us skip
      // Known hours: [] is a closed day. null means the official page was not clear.
      const spans = openSpans(spot.hours, w.ymd, weekday, sun);
      if (spans && spans.length === 0) continue;
      if (!allowed(spot)) continue;
      const drive = estimateDrive(start, spot, env.pace);
      for (const kindId of spot.kinds) {
        const kind = usable(spot.id, kindId);
        if (!kind) continue;
        const fit = spans ? fitWhileOpen(kind, spot, w, sun, earliestAt(drive), spans) : fitOpenEnded(kind, spot, w, sun, earliestAt(drive));
        if (!fit) continue;
        out.push({
          id: `${spot.id}:${kindId}:${w.ymd}`,
          type: "spot",
          refId: spot.id,
          kind,
          title: spot.name,
          place: {
            label: placeLabel(spot.city, spot.neighborhood),
            city: spot.city,
            point: { lat: spot.lat, lng: spot.lng },
            address: spot.address ? [spot.address, spot.city].filter(Boolean).join(", ") : null,
            approximate: false,
            region: drive.to,
          },
          mapsQuery: [spot.name, spot.address, spot.city, "CA"].filter(Boolean).join(", "),
          date: w.ymd,
          startMin: null,
          endMin: null,
          suggestedStart: fit.suggestedStart,
          part: fit.part,
          timeNote: fit.timeNote,
          minutes: spot.minutes,
          setting: spot.setting,
          vibes: spot.vibes,
          driveMin: drive.minutes,
          crossesBay: drive.crossesBay,
          cost: buildCost(kind, spotActivity(spot.costForTwo), drive, settings),
          costNote: null,
          url: spot.url,
          checked: spot.lastVerified,
          open: fit.open ? { from: fit.open[0], to: fit.open[1] } : null,
          hoursNote: fit.open ? (spot.hours?.note ?? null) : null,
          cuisineFamily: spot.cuisineFamily ?? null,
          // The line under the name: what the food is, or for a hike its route and length, or what a lookout looks at.
          cuisine: spot.cuisine ?? trailLine(spot.trail) ?? spot.view ?? null,
          summary: spot.cuisine ? `${spot.cuisine}.` : null,
          tips: spot.tips ?? null,
          // A venue is only as good as what is on that night.
          note: SCHEDULE_KINDS.has(kindId) ? "What is on changes from night to night. Check the calendar before you go." : null,
          flags: {
            unconfirmed: false,
            booking: Boolean(spot.bookingNeeded),
            bart: Boolean(spot.bartFriendly),
            timeUnknown: false,
            showsVary: SCHEDULE_KINDS.has(kindId),
            hoursUnknown: !spans && !spot.noFixedHours && !NO_HOURS_KINDS.has(kindId),
            sponsored: false,
          },
          fresh: { justAdded: false, openedDaysAgo: openedDaysAgo(spot.opened, w.ymd) },
          timely: { lastChance: false, lastChanceLabel: null, inSeason: Boolean(spot.seasons?.length) },
        });
      }
    }

    // Home dates and other ideas that need no place.
    for (const kind of catalog.kinds) {
      if (kind.source !== "template" || never.has(`kind:${kind.id}`)) continue;
      const fit = fitOpenEnded(
        kind,
        { setting: kind.setting, minutes: kind.typicalMinutes },
        w,
        sun,
        isToday ? now.minutes : w.startMin,
      );
      if (!fit) continue;
      const idea = pickIdea(kind, env.history, env.rng);
      const atHome = kind.group === "home";
      out.push({
        id: `${kind.id}:${w.ymd}`,
        type: "template",
        refId: kind.id,
        kind,
        title: idea ? `${kind.name}: ${idea}` : kind.name,
        place: null,
        mapsQuery: !atHome && idea ? `${idea} BART Station, CA` : null,
        date: w.ymd,
        startMin: null,
        endMin: null,
        suggestedStart: fit.suggestedStart,
        part: fit.part,
        timeNote: fit.timeNote,
        minutes: kind.typicalMinutes,
        setting: kind.setting,
        vibes: kind.vibes,
        driveMin: atHome ? 0 : null,
        crossesBay: false,
        cost: buildCost(kind, kind.typicalCostForTwo, null, settings),
        costNote: null,
        url: null,
        checked: null,
        open: null,
        hoursNote: null,
        cuisineFamily: null,
        cuisine: null,
        summary: kind.blurb,
        tips: null,
        note: null,
        flags: { unconfirmed: false, booking: false, bart: !atHome, timeUnknown: false, showsVary: false, hoursUnknown: false, sponsored: false },
        fresh: { justAdded: false, openedDaysAgo: null },
        timely: { lastChance: false, lastChanceLabel: null, inSeason: false },
      });
    }

    // Recurring rules ("first Friday of the month").
    for (const rule of catalog.recurring) {
      if (!recurringOccursOn(rule, w.ymd) || !allowed(rule)) continue;
      const kind = usable(rule.id, rule.kind);
      if (!kind) continue;
      const drive = estimateDrive(start, rule, env.pace);
      const fit = fitDated(kind, rule, parseClock(rule.startTime), parseClock(rule.endTime), w, sun, earliestAt(drive));
      if (!fit) continue;
      const startMin = parseClock(rule.startTime);
      out.push({
        id: `${rule.id}:${w.ymd}`,
        type: "recurring",
        refId: rule.id,
        kind,
        title: rule.name,
        place: {
          label: placeLabel(rule.city, rule.neighborhood),
          city: rule.city,
          point: { lat: rule.lat, lng: rule.lng },
          address: rule.address ? [rule.address, rule.city].filter(Boolean).join(", ") : null,
          approximate: false,
          region: drive.to,
        },
        mapsQuery: [rule.venue ?? rule.name, rule.address, rule.city, "CA"].filter(Boolean).join(", "),
        date: w.ymd,
        startMin,
        // Only show an end time the listing actually gave.
        endMin: rule.endTime ? fit.endMin : null,
        suggestedStart: fit.suggestedStart,
        part: fit.part,
        timeNote: null,
        minutes: rule.minutes,
        setting: rule.setting,
        vibes: rule.vibes,
        driveMin: drive.minutes,
        crossesBay: drive.crossesBay,
        cost: buildCost(kind, eventActivity(rule.cost), drive, settings),
        costNote: rule.cost.note ?? null,
        url: rule.url,
        checked: null,
        open: null,
        hoursNote: null,
        cuisineFamily: null,
        cuisine: null,
        summary: rule.summary,
        tips: null,
        note: rule.note ?? null,
        flags: {
          unconfirmed: !(rule.confirmedDates ?? []).includes(w.ymd),
          booking: rule.rsvpRequired,
          bart: false,
          timeUnknown: fit.timeUnknown,
          showsVary: false, hoursUnknown: false,
          sponsored: false,
        },
        fresh: { justAdded: false, openedDaysAgo: null },
        timely: { lastChance: false, lastChanceLabel: null, inSeason: rule.pattern.type === "nth-weekday" },
      });
    }

    // Annual festivals and seasonal runs, only while their confirmed dates are on.
    for (const rule of catalog.annual) {
      if (!annualRunsOn(rule, w.ymd) || !allowed(rule)) continue;
      const kind = usable(rule.id, rule.kind);
      if (!kind) continue;
      const drive = estimateDrive(start, rule, env.pace);
      const fit = fitDated(kind, rule, parseClock(rule.dailyStart), parseClock(rule.dailyEnd), w, sun, earliestAt(drive));
      if (!fit) continue;
      const lastDay = rule.nextDates!.end ?? rule.nextDates!.start;
      const oneDay = lastDay === rule.nextDates!.start;
      const daysLeft = daysBetween(w.ymd, lastDay);
      const lastChance = daysLeft <= 7;
      out.push({
        id: `${rule.id}:${w.ymd}`,
        type: "annual",
        refId: rule.id,
        kind,
        title: rule.name,
        place: {
          label: placeLabel(rule.city, rule.neighborhood),
          city: rule.city,
          point: { lat: rule.lat, lng: rule.lng },
          address: rule.address ? [rule.address, rule.city].filter(Boolean).join(", ") : null,
          approximate: false,
          region: drive.to,
        },
        mapsQuery: [rule.venue ?? rule.name, rule.address, rule.city, "CA"].filter(Boolean).join(", "),
        date: w.ymd,
        startMin: parseClock(rule.dailyStart),
        endMin: rule.dailyEnd ? fit.endMin : null,
        suggestedStart: fit.suggestedStart,
        part: fit.part,
        timeNote: null,
        minutes: rule.minutes,
        setting: rule.setting,
        vibes: rule.vibes,
        driveMin: drive.minutes,
        crossesBay: drive.crossesBay,
        cost: buildCost(kind, eventActivity(rule.cost), drive, settings),
        costNote: rule.cost.note ?? null,
        url: rule.url,
        checked: null,
        open: null,
        hoursNote: null,
        cuisineFamily: null,
        cuisine: null,
        summary: rule.summary,
        tips: null,
        note: rule.note ?? null,
        flags: { unconfirmed: false, booking: rule.rsvpRequired, bart: false, timeUnknown: fit.timeUnknown, showsVary: false, hoursUnknown: false, sponsored: false },
        fresh: { justAdded: false, openedDaysAgo: null },
        timely: {
          lastChance,
          lastChanceLabel: !lastChance
            ? null
            : oneDay
              ? "One day only, once a year"
              : daysLeft === 0
                ? "Last day for this"
                : daysLeft <= 2 && weekdayOf(lastDay) === 0
                  ? "Last weekend for this"
                  : `Ends ${weekdayName(lastDay)}, ${monthDay(lastDay)}`,
          inSeason: true,
        },
      });
    }

    // Dated events from the feeds.
    for (const ev of catalog.events) {
      const kind = usable(ev.id, ev.kind);
      if (!kind) continue;
      const lastStart = ev.occurrences.map((o) => isoToPacific(o.start)?.ymd ?? "").sort().at(-1) ?? "";
      for (const occ of ev.occurrences) {
        const s = isoToPacific(occ.start);
        if (!s || s.ymd !== w.ymd) continue;
        const e = occ.end ? isoToPacific(occ.end) : null;
        const zone = places.get(ev.zone);
        // The event's own page sometimes publishes the venue's map point. Then it is placed exactly, like a spot.
        const exact = typeof ev.lat === "number" && typeof ev.lng === "number" ? { lat: ev.lat, lng: ev.lng } : null;
        const spot = exact ?? zone ?? null;
        if (spot && !allowed(spot)) continue;
        const drive = spot ? estimateDrive(start, spot, env.pace) : null;
        const minutes = ev.minutes ?? kind.typicalMinutes;
        // A listing with only a date arrives as midnight: treat the time as unknown.
        const startMin = s.minutes === 0 && !occ.end ? null : s.minutes;
        const endMin = e ? e.minutes + (e.ymd > s.ymd ? 24 * 60 : 0) : null;
        const fit = fitDated(kind, { setting: ev.setting, minutes }, startMin, endMin, w, sun, earliestAt(drive));
        if (!fit) continue;
        const thisWeekOnly = daysBetween(now.ymd, lastStart) <= 7;
        out.push({
          id: `${ev.id}:${w.ymd}`,
          type: "event",
          refId: ev.id,
          kind,
          title: ev.title,
          place: {
            // A venue named for its town ("Berkeley Rose Garden") does not need the town said again.
            label: ev.venue
              ? ev.neighborhood
                ? `${ev.venue}, ${placeLabel(ev.city, ev.neighborhood)}`
                : placeLabel(ev.city, ev.venue)
              : placeLabel(ev.city ?? zone?.name, ev.neighborhood, catalog.area.wideName),
            city: ev.city ?? null,
            point: spot ? { lat: spot.lat, lng: spot.lng } : null,
            address: ev.address ?? null,
            approximate: !exact,
            near: !exact && Boolean(zone) && !zone?.wide,
            region: drive?.to ?? null,
          },
          // A street address makes the map link land on the door. Without one, the venue and its town are searched.
          mapsQuery: ev.address ? [ev.venue, ev.address, "CA"].filter(Boolean).join(", ") : ev.venue ? [ev.venue, ev.city, "CA"].filter(Boolean).join(", ") : null,
          date: w.ymd,
          startMin,
          endMin: occ.end ? fit.endMin : null,
          suggestedStart: fit.suggestedStart,
          part: fit.part,
          timeNote: null,
          minutes,
          setting: ev.setting,
          vibes: ev.vibes.length ? ev.vibes : kind.vibes,
          driveMin: drive?.minutes ?? null,
          crossesBay: drive?.crossesBay ?? false,
          cost: buildCost(kind, eventActivity(ev.cost), drive, settings),
          costNote: ev.cost.note ?? null,
          url: ev.url,
          checked: null,
          open: null,
          hoursNote: null,
          cuisineFamily: null,
          cuisine: null,
          summary: ev.summary,
          tips: null,
          note: null,
          flags: { unconfirmed: false, booking: ev.rsvpRequired, bart: false, timeUnknown: fit.timeUnknown, showsVary: false, hoursUnknown: false, sponsored: Boolean(ev.sponsored) },
          fresh: { justAdded: daysBetween(ev.firstSeen, now.ymd) <= 7, openedDaysAgo: null },
          timely: {
            lastChance: thisWeekOnly,
            // What the listing shows, not a promise about the future: a feed that lists one date does not say it never repeats.
            lastChanceLabel: thisWeekOnly ? (ev.occurrences.length === 1 ? "The only date listed" : "Listed for this week only") : null,
            inSeason: false,
          },
        });
      }
    }
  }
  return withoutDoubles(out);
}
