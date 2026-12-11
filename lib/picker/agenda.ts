// What's on: everything with a date in the days ahead, so nothing is missed
// just because the jar did not draw it. No distance, budget or weather filter
// here (each row says how far and the sheet says how much); only what the
// picker never shows anyway: the never list, hidden items, things already over.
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
  // Places and home dates have no date of their own, so they are not built at all.
  const dated: Catalog = { ...catalog, spots: [] };
  return buildCandidates(dated, wholeDays(env, span), env)
    .filter((c) => c.type === "event" || c.type === "annual" || c.type === "recurring")
    .map((c) => {
      const wx = windowWeather(env.forecast, c.date, c.suggestedStart, c.suggestedStart + Math.min(c.minutes, 180));
      return scoreCandidate(c, stats, wx, env.settings.foodLove);
    })
    .sort(byStart);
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
