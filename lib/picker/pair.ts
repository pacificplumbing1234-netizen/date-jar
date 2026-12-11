// Stacked dates: what goes well with an idea. One add-on at most (a meal, a
// treat, or food to take along), close to the main stop, open when the two of
// you would get there, and inside the night's time and budget. An add-on is
// only ever offered, never drawn, and only from places whose opening hours
// are known: a pairing that ends at a locked door is worse than none.
import type { Catalog, Spot } from "../schema";
import { placeLabel } from "./candidates";
import { estimateDrive, kmBetween } from "./geo";
import { openSpans } from "./hours";
import { budgetLimit, TIME_LIMIT } from "./pick";
import { pacific, weekdayOf } from "./time";
import { sunFor } from "./weather";
import type { Env, Filters, Scored } from "./types";

export type PairRole = "meal" | "treat" | "pickup";
export type PairOrder = "before" | "after";

export interface Pairing {
  id: string;
  role: PairRole;
  order: PairOrder;
  /** "dinner", "lunch", "brunch", "breakfast", "dessert", "a drink", "food to take along" */
  label: string;
  spotId: string;
  name: string;
  cuisine: string | null;
  where: string;
  mapsQuery: string;
  url: string;
  /** from the main stop to this one (or this one to the main stop, when it comes first) */
  gap: { minutes: number; mode: "walk" | "drive" };
  /** about when the two of you would get there, minutes after midnight */
  at: number;
  /** the open stretch that visit falls in */
  open: { from: number; to: number };
  hoursNote: string | null;
  /** how long it adds, travel between the stops included */
  addsMinutes: number;
  /** for two; `costConfirmed` is false when it is what this kind of place usually runs */
  cost: [number, number];
  costConfirmed: boolean;
}

type Want = { role: PairRole; order: PairOrder };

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
  "cheap-eats-crawl": THEN_DESSERT,
  "food-truck-night": THEN_DESSERT,
};

/** What a place of each kind can be for another date. */
const ROLES: Record<string, PairRole[]> = {
  "new-restaurant": ["meal"],
  brunch: ["meal"],
  "cheap-eats-crawl": ["meal", "pickup"],
  "food-truck-night": ["meal"],
  "takeout-park-picnic": ["pickup", "meal"],
  "dessert-crawl": ["treat", "pickup"],
  "wine-cider-tasting": ["treat"],
};

/** How long each kind of add-on takes at the place itself. */
const STAY: Record<PairRole, number> = { meal: 75, treat: 40, pickup: 20 };
/** It has to be open at least this long after arriving. */
const NEEDS_OPEN: Record<PairRole, number> = { meal: 60, treat: 45, pickup: 15 };
const WALK_KM = 1.2; // about a 15 minute walk
const WALK_MIN_PER_KM = 12.5;
const MAX_DRIVE_GAP = 12;

const roundUp = (n: number, to: number) => Math.ceil(n / to) * to;
const roundDown = (n: number, to: number) => Math.floor(n / to) * to;

function mealWord(at: number, spot: Spot): string {
  if (at < 10 * 60 + 30) return "breakfast";
  if (at < 15 * 60) return spot.kinds.includes("brunch") ? "brunch" : "lunch";
  if (at < 16 * 60) return "a late lunch";
  if (at < 17 * 60) return "an early dinner";
  return "dinner";
}

function labelFor(role: PairRole, at: number, spot: Spot): string {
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
  if (!wants || !here || main.place?.approximate) return [];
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
      const gap: Pairing["gap"] =
        km <= WALK_KM
          ? { mode: "walk", minutes: Math.max(2, Math.round(km * WALK_MIN_PER_KM)) }
          : { mode: "drive", minutes: estimateDrive(here, spot).minutes };
      if (gap.mode === "drive" && gap.minutes > MAX_DRIVE_GAP) continue;

      const spans = openSpans(spot.hours, main.date, weekday, sun);
      if (!spans || spans.length === 0) continue; // not known, or closed that day

      const stay = STAY[want.role];
      let at = want.order === "after" ? roundUp(end + gap.minutes, 15) : roundDown(main.suggestedStart - gap.minutes - stay, 15);
      // A venue with no listed start (shows vary by night) gets a normal dinner hour, not a guess worked back from one.
      if (want.order === "before" && !hasListedStart(main) && main.suggestedStart >= 17 * 60) at = Math.max(at, 17 * 60);
      // Food first means leaving earlier: there has to be time to get there.
      if (want.order === "before" && main.date === now.ymd && at < now.minutes + estimateDrive(env.start, spot).minutes) continue;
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
