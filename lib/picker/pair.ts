// Stacked dates: what goes well with an idea. One add-on at most: a meal, a
// treat, food to take along, or a second thing to do. It is close to the main
// stop, open (or on) when the two of you would get there, and inside the
// night's time and budget. Food only comes from places whose opening hours are
// known, and a second thing to do only when both have a real time to plan
// around: a pairing that ends at a locked door is worse than none.
//
// The add-ons come grouped into slots ("Dinner before", "Dessert after",
// "Something after"), so the card can ask what to add and then let the two of
// you flip through every option in that slot, as many times as you like.
import type { Catalog, Group, Kind, Spot } from "../schema";
import { placeLabel } from "./candidates";
import { estimateDrive, kmBetween } from "./geo";
import { openSpans } from "./hours";
import { budgetLimit, TIME_LIMIT } from "./pick";
import { formatClock, pacific, weekdayOf } from "./time";
import { sunFor } from "./weather";
import type { Env, Filters, Scored } from "./types";

export type PairRole = "meal" | "treat" | "pickup" | "activity";
export type PairOrder = "before" | "after";
type FoodRole = Exclude<PairRole, "activity">;

export interface Pairing {
  id: string;
  role: PairRole;
  order: PairOrder;
  /** "dinner", "lunch", "brunch", "breakfast", "dessert", "a drink", "food to take along"; for a second thing to do, its kind ("Comedy show") */
  label: string;
  /** the color it wears as a stop on the card */
  group: Group;
  spotId: string;
  name: string;
  cuisine: string | null;
  where: string;
  mapsQuery: string;
  url: string;
  /** from the main stop to this one (or this one to the main stop, when it comes first) */
  gap: { minutes: number; mode: "walk" | "drive"; /** one end is only known to its neighborhood, so the minutes are said with "about" */ about?: boolean };
  /** about when the two of you would get there, minutes after midnight */
  at: number;
  /** the open stretch that visit falls in */
  open: { from: number; to: number };
  /** a second thing to do says its own time ("starts at 8pm", "before dark"); food leaves this null and says "open until" */
  timeText: string | null;
  hoursNote: string | null;
  /** how long it adds, travel between the stops included */
  addsMinutes: number;
  /** for two; `costConfirmed` is false when it is what this kind of place usually runs */
  cost: [number, number];
  costConfirmed: boolean;
}

type Want = { role: FoodRole; order: PairOrder };

const THEN_EAT: Want[] = [
  { role: "meal", order: "after" },
  { role: "treat", order: "after" },
];
const SHOW: Want[] = [
  { role: "meal", order: "before" },
  { role: "treat", order: "after" },
];
const THEN_DESSERT: Want[] = [{ role: "treat", order: "after" }];

/** What each kind of date likes added, best first. A kind that is missing gets no offer. */
const WANTS: Record<string, Want[]> = {
  "sunset-spot": THEN_EAT,
  "sunrise-spot": THEN_EAT,
  "hike-short": THEN_EAT,
  "hike-big": THEN_EAT,
  "shoreline-walk": THEN_EAT,
  "botanical-garden": THEN_EAT,
  "bike-ride": THEN_EAT,
  paddle: THEN_EAT,
  // A picnic needs a picnic: the food comes first.
  picnic: [{ role: "pickup", order: "before" }],
  theater: SHOW,
  "comedy-show": SHOW,
  "live-music-free": SHOW,
  "live-music": SHOW,
  "game-cafe": THEN_EAT,
  "guided-walk": THEN_EAT,
  dance: SHOW,
  "outdoor-movie": SHOW,
  "talk-lecture": SHOW,
  "gallery-opening": THEN_EAT,
  "art-walk": THEN_EAT,
  "free-museum-day": THEN_EAT,
  "bookstore-cafe": THEN_EAT,
  "climbing-gym": THEN_EAT,
  "roller-skating": THEN_EAT,
  "bowling-arcade": THEN_EAT,
  "holiday-market-lights": THEN_EAT,
  seasonal: THEN_EAT,
  "ferry-ride": THEN_EAT,
  "tourists-at-home": THEN_EAT,
  "steam-train-carousel": THEN_EAT,
  "wine-cider-tasting": [{ role: "meal", order: "after" }],
  "new-restaurant": THEN_DESSERT,
  "dinner-out": THEN_DESSERT,
  "cheap-eats-crawl": THEN_DESSERT,
  "food-truck-night": THEN_DESSERT,
};

/** What a place of each kind can be for another date. */
const ROLES: Record<string, FoodRole[]> = {
  "new-restaurant": ["meal"],
  "dinner-out": ["meal"],
  brunch: ["meal"],
  "cheap-eats-crawl": ["meal", "pickup"],
  "food-truck-night": ["meal"],
  "takeout-park-picnic": ["pickup", "meal"],
  "dessert-crawl": ["treat", "pickup"],
  "wine-cider-tasting": ["treat"],
};

/** How long each kind of add-on takes at the place itself. */
const STAY: Record<FoodRole, number> = { meal: 75, treat: 40, pickup: 20 };
/** It has to be open at least this long after arriving. */
const NEEDS_OPEN: Record<FoodRole, number> = { meal: 60, treat: 45, pickup: 15 };
const WALK_KM = 1.2; // about a 15 minute walk
const WALK_MIN_PER_KM = 12.5;
const MAX_DRIVE_GAP = 12;
/** A main stop known only to its neighborhood: food has to be this close to the neighborhood's middle to count as nearby. */
const NEAR_KM = 2.5;
/** Between two things to do. */
const MAX_ACTIVITY_GAP = 15;
/** The longest wait worth planning between two things to do. */
const MAX_WAIT = 75;

const roundUp = (n: number, to: number) => Math.ceil(n / to) * to;
const roundDown = (n: number, to: number) => Math.floor(n / to) * to;

function mealWord(at: number, spot: Spot): string {
  if (at < 10 * 60 + 30) return "breakfast";
  if (at < 15 * 60) return spot.kinds.includes("brunch") ? "brunch" : "lunch";
  if (at < 16 * 60) return "a late lunch";
  if (at < 17 * 60) return "an early dinner";
  return "dinner";
}

function labelFor(role: FoodRole, at: number, spot: Spot): string {
  if (role === "meal") return mealWord(at, spot);
  if (role === "pickup") return "food to take along";
  return spot.kinds.includes("dessert-crawl") ? "dessert" : "a drink";
}

function costOf(spot: Spot, catalog: Catalog, kindId: string): { range: [number, number]; confirmed: boolean } {
  if (spot.costForTwo === "free") return { range: [0, 0], confirmed: true };
  if (spot.costForTwo) return { range: spot.costForTwo, confirmed: true };
  const kind = catalog.kinds.find((k) => k.id === kindId);
  return { range: kind?.typicalCostForTwo ?? [0, 0], confirmed: false };
}

const hasListedStart = (c: Scored) => c.startMin !== null && !c.flags.timeUnknown;

/** When the main stop is over: its listed end, a little after the sunset, or its usual length. */
function mainEnd(main: Scored, sunsetMin: number): number {
  if (hasListedStart(main) && main.endMin !== null) return main.endMin;
  if (main.kind.id === "sunset-spot") return sunsetMin + 20;
  return main.suggestedStart + main.minutes;
}

/**
 * Add-ons that fit an idea, best first: the kind of add-on this date likes,
 * then food the two of us love, then walkable before a drive, then the nearest.
 */
export function pairingsFor(main: Scored, catalog: Catalog, env: Env, filters: Filters): Pairing[] {
  const wants = WANTS[main.kind.id];
  const here = main.place?.point;
  // A feed event is placed by neighborhood at best. That is near enough to offer food, never to promise a walk.
  const rough = Boolean(main.place?.approximate);
  if (!wants || !here || (rough && !main.place?.near)) return [];
  const sun = sunFor(main.date, env.forecast);
  const weekday = weekdayOf(main.date);
  const now = pacific(env.now);
  const never = new Set(env.nevers);
  const budget = budgetLimit(filters, env.settings) * 1.25;
  const timeLimit = TIME_LIMIT[filters.timeAvailable];
  const mainMid = (main.cost.total[0] + main.cost.total[1]) / 2;
  const end = mainEnd(main, sun.sunsetMin);

  const out: { rank: number; loved: boolean; pairing: Pairing }[] = [];
  wants.forEach((want, rank) => {
    for (const spot of catalog.spots) {
      if (spot.status !== "active" || spot.id === main.refId || never.has(spot.id)) continue;
      if (spot.cuisineFamily && env.settings.foodSkip.includes(spot.cuisineFamily)) continue;
      const kindId = spot.kinds.find((k) => ROLES[k]?.includes(want.role));
      if (!kindId || never.has(`kind:${kindId}`)) continue;
      // A creamery or a bakery is a treat or a pickup, not dinner.
      if (want.role === "meal" && spot.kinds.includes("dessert-crawl")) continue;
      // After a meal, the treat is dessert, not another tasting.
      if (main.kind.group === "food" && want.role === "treat" && !spot.kinds.includes("dessert-crawl")) continue;
      if (out.some((o) => o.pairing.spotId === spot.id)) continue;

      const km = kmBetween(here, spot);
      if (rough && km > NEAR_KM) continue;
      const gap: Pairing["gap"] = rough
        ? { mode: "drive", minutes: estimateDrive(here, spot, env.pace).minutes, about: true }
        : km <= WALK_KM
          ? { mode: "walk", minutes: Math.max(2, Math.round(km * WALK_MIN_PER_KM)) }
          : { mode: "drive", minutes: estimateDrive(here, spot, env.pace).minutes };
      if (gap.mode === "drive" && gap.minutes > MAX_DRIVE_GAP) continue;

      const spans = openSpans(spot.hours, main.date, weekday, sun);
      if (!spans || spans.length === 0) continue; // not known, or closed that day

      const stay = STAY[want.role];
      let at = want.order === "after" ? roundUp(end + gap.minutes, 15) : roundDown(main.suggestedStart - gap.minutes - stay, 15);
      // A venue with no listed start (shows vary by night) gets a normal dinner hour, not a guess worked back from one.
      if (want.order === "before" && !hasListedStart(main) && main.suggestedStart >= 17 * 60) at = Math.max(at, 17 * 60);
      // Food first means leaving earlier: there has to be time to get there.
      if (want.order === "before" && main.date === now.ymd && at < now.minutes + estimateDrive(env.start, spot, env.pace).minutes) continue;
      const span = spans.find(([o, c]) => at >= o && at + NEEDS_OPEN[want.role] <= c);
      if (!span) continue;

      const addsMinutes = gap.minutes + stay;
      if (main.minutes + addsMinutes > timeLimit) continue;
      const cost = costOf(spot, catalog, kindId);
      if (mainMid + (cost.range[0] + cost.range[1]) / 2 > budget) continue;

      out.push({
        rank,
        loved: Boolean(spot.cuisineFamily && env.settings.foodLove.includes(spot.cuisineFamily)),
        pairing: {
        id: `${main.id}+${spot.id}`,
        role: want.role,
        order: want.order,
        label: labelFor(want.role, at, spot),
        group: "food",
        timeText: null,
        spotId: spot.id,
        name: spot.name,
        cuisine: spot.cuisine ?? null,
        where: placeLabel(spot.city, spot.neighborhood),
        mapsQuery: [spot.name, spot.address, spot.city, "CA"].filter(Boolean).join(", "),
        url: spot.url,
        gap,
        at,
        open: { from: span[0], to: span[1] },
        hoursNote: spot.hours?.note ?? null,
        addsMinutes,
        cost: cost.range,
        costConfirmed: cost.confirmed,
        },
      });
    }
  });
  const drive = (p: Pairing) => Number(p.gap.mode === "drive");
  return out
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        Number(b.loved) - Number(a.loved) || // food the two of us love comes first
        drive(a.pairing) - drive(b.pairing) ||
        a.pairing.gap.minutes - b.pairing.gap.minutes,
    )
    .map((o) => o.pairing);
}

// ---- a second thing to do ---------------------------------------------------------------

const closeClock = (min: number) => (min % 1440 === 0 ? "midnight" : formatClock(min));
const mid = (r: [number, number]) => (r[0] + r[1]) / 2;

/** An event's venue, as its place label leads with it ("BAMPFA, Berkeley"). Empty for anything placed exactly. */
const venueOf = (c: Scored) => (c.place?.approximate ? c.place.label.split(",")[0].trim().toLowerCase() : "");

/**
 * True when one of the two is simply the place the other happens at: a film at
 * the museum "then the museum" is one stop said twice.
 */
export function sameVenue(a: Scored, b: Scored): boolean {
  const at = (venue: string, other: Scored) => venue.length >= 4 && other.title.toLowerCase().includes(venue);
  return at(venueOf(a), b) || at(venueOf(b), a);
}

/** Whether this kind of date belongs to the part of the day that starts at `at`. */
function fitsPart(kind: Kind, at: number): boolean {
  const t = kind.timesOfDay;
  if (at < 11 * 60) return t.includes("morning");
  if (at < 14 * 60) return t.includes("midday") || t.includes("morning") || t.includes("afternoon");
  if (at < 17 * 60) return t.includes("afternoon");
  if (at < 20 * 60 + 30) return t.includes("evening");
  return t.includes("night") || t.includes("evening");
}

/**
 * Other ideas from the same search that make a second stop: on the same day, near
 * the first, and at a time that really follows it (or really comes before it).
 * Both stops need a time that can be planned around, so anything whose start is
 * not known, whose hours are not known, or whose shows change nightly is left out.
 */
export function activityPairingsFor(main: Scored, pool: Scored[], env: Env, filters: Filters): Pairing[] {
  const here = main.place?.point;
  if (!here || main.type === "template" || main.kind.group === "home") return [];
  if (main.place?.approximate && !main.place.near) return [];
  if (main.flags.timeUnknown) return [];
  const sun = sunFor(main.date, env.forecast);
  const now = pacific(env.now);
  const budget = budgetLimit(filters, env.settings) * 1.25;
  const timeLimit = TIME_LIMIT[filters.timeAvailable];
  const start = hasListedStart(main) ? main.startMin! : main.suggestedStart;
  const end = mainEnd(main, sun.sunsetMin);

  const out: { other: boolean; score: number; pairing: Pairing }[] = [];
  const seen = new Set<string>();
  for (const c of pool) {
    if (c.date !== main.date || c.refId === main.refId || c.kind.id === main.kind.id || seen.has(c.refId)) continue;
    if (c.type === "template" || c.kind.group === "food" || c.kind.group === "home") continue;
    const there = c.place?.point;
    if (!there || !c.mapsQuery || !c.url) continue;
    if (c.place!.approximate && !c.place!.near) continue;
    if (c.flags.timeUnknown || c.flags.hoursUnknown || c.flags.showsVary) continue;
    if (sameVenue(main, c)) continue;

    const rough = Boolean(main.place?.approximate || c.place!.approximate);
    const km = kmBetween(here, there);
    const gap: Pairing["gap"] =
      !rough && km <= WALK_KM
        ? { mode: "walk", minutes: Math.max(2, Math.round(km * WALK_MIN_PER_KM)) }
        : { mode: "drive", minutes: estimateDrive(here, there, env.pace).minutes, ...(rough ? { about: true } : {}) };
    if (gap.mode === "drive" && gap.minutes > MAX_ACTIVITY_GAP) continue;

    const stay = Math.min(c.minutes, 120);
    let order: PairOrder | null = null;
    let at = 0;
    let span: { from: number; to: number };
    let timeText: string | null;
    if (c.startMin !== null) {
      // It has a start of its own: it either follows the first stop closely, or ends in time for it.
      const itsEnd = c.endMin ?? c.startMin + c.minutes;
      const wait = c.startMin - (end + gap.minutes);
      const lead = start - (itsEnd + gap.minutes);
      if (wait >= 0 && wait <= MAX_WAIT) order = "after";
      else if (lead >= 0 && lead <= MAX_WAIT) order = "before";
      at = c.startMin;
      span = { from: c.startMin, to: itsEnd };
      timeText = `starts at ${formatClock(c.startMin)}`;
    } else {
      // Open-ended: a place with hours, or one that needs none. Outdoors by day means done before dark.
      const byDay = c.kind.group === "outdoors" && c.setting === "outside" && !c.kind.timesOfDay.some((t) => t === "evening" || t === "night");
      // No hours and not simply outdoors by day (a ferry, a house museum): nothing says it is there at that hour.
      if (!c.open && !byDay) continue;
      // A sunrise is its own outing, and a sunset spot only counts if the visit takes in the sunset.
      if (c.kind.id === "sunrise-spot") continue;
      const from = c.open?.from ?? 8 * 60;
      const to = Math.min(c.open?.to ?? 22 * 60, byDay ? sun.sunsetMin : 24 * 60);
      const after = roundUp(end + gap.minutes, 15);
      const before = roundDown(start - gap.minutes - stay, 15);
      const seesSunset = (t: number) => c.kind.id !== "sunset-spot" || (t <= sun.sunsetMin - 15 && t + stay >= sun.sunsetMin);
      if (after >= from && after + Math.min(stay, 60) <= to && fitsPart(c.kind, after) && seesSunset(after)) {
        order = "after";
        at = after;
      } else if (
        before >= from &&
        before + stay <= to &&
        fitsPart(c.kind, before) &&
        seesSunset(before) &&
        !(main.date === now.ymd && before < now.minutes + estimateDrive(env.start, there, env.pace).minutes)
      ) {
        order = "before";
        at = before;
      }
      span = { from, to };
      timeText = c.open ? `open until ${closeClock(c.open.to)}` : byDay ? "any time before dark" : null;
    }
    if (!order) continue;

    const addsMinutes = gap.minutes + stay;
    if (main.minutes + addsMinutes > timeLimit) continue;
    if (mid(main.cost.total) + mid(c.cost.total) > budget) continue;

    seen.add(c.refId);
    out.push({
      other: c.kind.group !== main.kind.group,
      score: c.score,
      pairing: {
        id: `${main.id}+${c.refId}`,
        role: "activity",
        order,
        label: c.kind.name,
        group: c.kind.group,
        spotId: c.refId,
        name: c.title,
        cuisine: null,
        where: c.place!.label,
        mapsQuery: c.mapsQuery,
        url: c.url,
        gap,
        at,
        open: span,
        timeText,
        hoursNote: c.hoursNote,
        addsMinutes,
        cost: c.cost.total,
        costConfirmed: c.cost.activity !== null,
      },
    });
  }
  // A change of scene first (a walk before a show, not two shows), then the nearer, then the one the picker likes more.
  return out
    .sort((a, b) => Number(b.other) - Number(a.other) || a.pairing.gap.minutes - b.pairing.gap.minutes || b.score - a.score)
    .slice(0, 12)
    .map((o) => o.pairing);
}

// ---- slots: what can be added, by what it is and when ---------------------------------------

export interface AddSlot {
  /** "meal:before", "treat:after", "pickup:before", "do:after", "do:before" */
  key: string;
  /** "Dinner before", "Dessert after", "Food to take along", "Something after" */
  label: string;
  /** true for meals, treats and pickups; false for a second thing to do */
  food: boolean;
  options: Pairing[];
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Everything that can be added to an idea, grouped the way a person would ask for it. Empty when nothing fits. */
export function addSlots(main: Scored, catalog: Catalog, env: Env, filters: Filters, pool: Scored[]): AddSlot[] {
  const slots: AddSlot[] = [];
  for (const p of pairingsFor(main, catalog, env, filters)) {
    const key = `${p.role}:${p.order}`;
    let slot = slots.find((x) => x.key === key);
    if (!slot) {
      const label = p.role === "pickup" ? "Food to take along" : `${cap(p.label.replace(/^an? /, ""))} ${p.order}`;
      slots.push((slot = { key, label, food: true, options: [] }));
    }
    slot.options.push(p);
  }
  for (const p of activityPairingsFor(main, pool, env, filters)) {
    const key = `do:${p.order}`;
    let slot = slots.find((x) => x.key === key);
    if (!slot) slots.push((slot = { key, label: `Something ${p.order}`, food: false, options: [] }));
    slot.options.push(p);
  }
  return slots;
}
