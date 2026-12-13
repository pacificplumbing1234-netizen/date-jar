// What's on: everything with a date in the days ahead, so nothing is missed
// just because the jar did not draw it. No budget or weather filter here (the
// sheet says how much); only what the picker never shows anyway: the never
// list, hidden items, things already over. It keeps to a reach, about half an
// hour's drive unless the two of them widen it (Blake, 2026-12-13: "a natural
// radius of 30 mins drive, with option to increase it").
import { isFree } from "../format";
import type { Catalog } from "../schema";
import { buildCandidates, wholeDays } from "./candidates";
import { historyStats, scoreCandidate } from "./score";
import { addDays, pacific } from "./time";
import type { Env, Scored } from "./types";
import { windowWeather } from "./weather";

/** The longest stretch the list covers. */
export const AGENDA_DAYS = 30;
/** On this many days or more in the stretch, a thing is listed once instead of on every day. */
const SEVERAL_DAYS = 3;

export interface AgendaDay {
  ymd: string;
  items: Scored[];
}

export interface AgendaRepeat {
  /** its next day */
  next: Scored;
  /** every day in the stretch it is on, in order */
  dates: string[];
}

export interface Agenda {
  days: AgendaDay[];
  /** on several days: weekly regulars in a month, a light show that runs nightly */
  repeats: AgendaRepeat[];
  /** how many different things, not how many rows */
  count: number;
}

const startOf = (c: Scored) => (c.startMin !== null && !c.flags.timeUnknown ? c.startMin : c.suggestedStart);
const byStart = (a: Scored, b: Scored) => a.date.localeCompare(b.date) || startOf(a) - startOf(b) || a.title.localeCompare(b.title);

/** Every dated thing in the next `span` days: feed events, seasonal runs and the regulars, one entry per day it is on. */
export function agendaPool(catalog: Catalog, env: Env, span = AGENDA_DAYS): Scored[] {
  const today = pacific(env.now).ymd;
  const stats = historyStats(env.history, today);
  const saved = new Set(env.saved ?? []);
  // Places and home dates have no date of their own, so they are not built at all.
  const dated: Catalog = { ...catalog, spots: [] };
  const pool = buildCandidates(dated, wholeDays(env, span), env)
    .filter((c) => c.type === "event" || c.type === "annual" || c.type === "recurring")
    .map((c) => {
      const wx = windowWeather(env.forecast, c.date, c.suggestedStart, c.suggestedStart + Math.min(c.minutes, 180));
      return scoreCandidate(c, stats, wx, env.settings.foodLove, saved);
    })
    .sort(byStart);
  // Two showings on one day (a matinee and an evening) share an id in the picker, which only ever
  // keeps one. Here both are listed, so the later ones get an id of their own.
  const used = new Map<string, number>();
  return pool.map((c) => {
    const n = used.get(c.id) ?? 0;
    used.set(c.id, n + 1);
    return n === 0 ? c : { ...c, id: `${c.id}:${n + 1}` };
  });
}

/** How far out What's on looks: half an hour's drive, an hour, or anywhere. */
export const AGENDA_REACHES = ["30", "60", "any"] as const;
export type AgendaReach = (typeof AGENDA_REACHES)[number];
export const REACH_MINUTES: Record<AgendaReach, number | null> = { "30": 30, "60": 60, any: null };
/** The reach the list opens at. */
export const USUAL_REACH: AgendaReach = "30";

/**
 * The pool kept to a reach. Drive times are rough, so two minutes over still counts (as the
 * jar's own distance choice does). A thing whose place is not known is only listed under
 * "anywhere": it cannot be promised to be near.
 */
export function agendaWithin(pool: Scored[], reach: AgendaReach): Scored[] {
  const limit = REACH_MINUTES[reach];
  return limit === null ? pool : pool.filter((c) => c.driveMin !== null && c.driveMin <= limit + 2);
}

/** The next reach out that would show more, or null when this one already shows everything. */
export function widerReach(pool: Scored[], reach: AgendaReach): AgendaReach | null {
  const count = (r: AgendaReach) => new Set(agendaWithin(pool, r).map((c) => c.refId)).size;
  const here = count(reach);
  for (const r of AGENDA_REACHES.slice(AGENDA_REACHES.indexOf(reach) + 1)) if (count(r) > here) return r;
  return null;
}

/** The pool cut to the first `span` days and grouped: by day, with anything on several days listed once. */
export function agendaFor(pool: Scored[], today: string, span: number): Agenda {
  const last = addDays(today, span - 1);
  const inRange = pool.filter((c) => c.date >= today && c.date <= last);
  const datesOf = new Map<string, string[]>();
  for (const c of inRange) {
    const list = datesOf.get(c.refId) ?? [];
    if (!list.includes(c.date)) list.push(c.date);
    datesOf.set(c.refId, list);
  }
  const days = new Map<string, Scored[]>();
  const repeats = new Map<string, AgendaRepeat>();
  for (const c of inRange) {
    const dates = datesOf.get(c.refId)!;
    if (dates.length >= SEVERAL_DAYS) {
      if (!repeats.has(c.refId)) repeats.set(c.refId, { next: c, dates });
      continue;
    }
    days.set(c.date, [...(days.get(c.date) ?? []), c]);
  }
  return {
    days: [...days.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([ymd, items]) => ({ ymd, items })),
    repeats: [...repeats.values()].sort((a, b) => byStart(a.next, b.next)),
    count: datesOf.size,
  };
}

// ---- narrowing the list ---------------------------------------------------------------
// A long list is easier with a few plain types to pick from. They are coarser
// than the 48 kinds on purpose: "is there any music on?" is the question, not
// "free live music or ticketed live music?".

export const AGENDA_TYPES = [
  { id: "music", label: "Music", kinds: ["live-music", "live-music-free"] },
  { id: "shows", label: "Comedy & shows", kinds: ["comedy-show", "theater", "outdoor-movie"] },
  { id: "art", label: "Art", kinds: ["gallery-opening", "art-walk", "free-museum-day", "bookstore-cafe"] },
  { id: "talks", label: "Talks & classes", kinds: ["talk-lecture", "cooking-class", "wine-cider-tasting"] },
  {
    id: "outdoors",
    label: "Outdoors",
    kinds: ["guided-walk", "bike-ride", "bike-party", "stargazing", "botanical-garden", "shoreline-walk", "paddle", "hike-short", "hike-big", "picnic", "sunset-spot", "sunrise-spot", "takeout-park-picnic", "ferry-ride", "tourists-at-home", "steam-train-carousel"],
  },
  { id: "markets", label: "Markets & fairs", kinds: ["farmers-market", "street-fair", "festival", "food-truck-night"] },
  { id: "seasonal", label: "Seasonal", kinds: ["holiday-market-lights", "seasonal"] },
  { id: "active", label: "Dancing & games", kinds: ["dance", "bowling-arcade", "climbing-gym", "roller-skating", "game-cafe"] },
  { id: "food", label: "Food", kinds: ["new-restaurant", "dinner-out", "brunch", "cheap-eats-crawl", "dessert-crawl"] },
] as const;

export type AgendaTypeId = (typeof AGENDA_TYPES)[number]["id"];
/** What the list is narrowed to: everything, only what is free for certain, what the two of you saved, or one type. */
export type AgendaPick = "all" | "free" | "saved" | AgendaTypeId;

const NONE: ReadonlySet<string> = new Set();

const TYPE_OF_KIND = new Map<string, AgendaTypeId>(AGENDA_TYPES.flatMap((t) => t.kinds.map((k) => [k, t.id] as [string, AgendaTypeId])));
/** A kind added later without a type still lands somewhere sensible, by its group. */
const TYPE_OF_GROUP: Record<Scored["kind"]["group"], AgendaTypeId> = {
  outdoors: "outdoors",
  food: "food",
  culture: "shows",
  active: "active",
  events: "markets",
  home: "active",
  "micro-adventure": "outdoors",
};

export function agendaTypeOf(kind: { id: string; group: Scored["kind"]["group"] }): AgendaTypeId {
  return TYPE_OF_KIND.get(kind.id) ?? TYPE_OF_GROUP[kind.group];
}

const matches = (c: Scored, pick: AgendaPick, saved: ReadonlySet<string>) =>
  pick === "all" || (pick === "free" ? isFree(c) : pick === "saved" ? saved.has(c.refId) : agendaTypeOf(c.kind) === pick);

/** The same list, narrowed. Days left with nothing are dropped. */
export function narrowAgenda(agenda: Agenda, pick: AgendaPick, saved: ReadonlySet<string> = NONE): Agenda {
  if (pick === "all") return agenda;
  const days = agenda.days.map((d) => ({ ymd: d.ymd, items: d.items.filter((c) => matches(c, pick, saved)) })).filter((d) => d.items.length > 0);
  const repeats = agenda.repeats.filter((r) => matches(r.next, pick, saved));
  return { days, repeats, count: new Set([...days.flatMap((d) => d.items), ...repeats.map((r) => r.next)].map((c) => c.refId)).size };
}

/** How many different things each choice would show, so an empty one is never offered. */
export function agendaCounts(agenda: Agenda, saved: ReadonlySet<string> = NONE): Record<AgendaPick, number> {
  const seen = new Map<string, Scored>();
  for (const c of [...agenda.days.flatMap((d) => d.items), ...agenda.repeats.map((r) => r.next)]) if (!seen.has(c.refId)) seen.set(c.refId, c);
  const counts = Object.fromEntries([["all", seen.size], ["free", 0], ["saved", 0], ...AGENDA_TYPES.map((t) => [t.id, 0])]) as Record<AgendaPick, number>;
  for (const c of seen.values()) {
    counts[agendaTypeOf(c.kind)]++;
    if (isFree(c)) counts.free++;
    if (saved.has(c.refId)) counts.saved++;
  }
  return counts;
}
