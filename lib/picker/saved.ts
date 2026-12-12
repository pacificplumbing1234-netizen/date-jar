// Saved for later: for each idea the two of us saved, the next day it can be
// done in the month ahead. A saved place is nearly always possible; a saved
// event has its day; a seasonal run may be out of season (then there is no
// next day, and the list says so instead of guessing).
import type { SavedIdea } from "../jar/doc";
import type { Catalog } from "../schema";
import { buildCandidates, wholeDays } from "./candidates";
import { historyStats, scoreCandidate } from "./score";
import { daysBetween, pacific } from "./time";
import type { Env, Scored } from "./types";
import { windowWeather } from "./weather";

/** How far ahead "next" looks. */
export const SAVED_DAYS = 30;
/** A saved idea that ends within this many days is worth one quiet line on the home screen. */
export const ENDING_DAYS = 7;

export interface SavedView {
  idea: SavedIdea;
  /** the next day it can be done, with everything the details sheet needs; null when it is not on in the stretch */
  next: Scored | null;
}

/** A dated event whose last listed day has passed. A saved plan is worth nothing once its date is gone. */
export const savedIsOver = (idea: SavedIdea, today: string) => Boolean(idea.until && idea.until < today);

const startOf = (c: Scored) => (c.startMin !== null && !c.flags.timeUnknown ? c.startMin : c.suggestedStart);

/** The saved list as it stands today: what is over is left out, what ends soonest leads, then by next day, then newest saved. */
export function savedViews(catalog: Catalog, env: Env, saved: SavedIdea[]): SavedView[] {
  const today = pacific(env.now).ymd;
  const live = saved.filter((s) => !savedIsOver(s, today));
  if (live.length === 0) return [];
  const ids = new Set(live.map((s) => s.refId));
  // Only what was saved is built, so a month of days stays cheap.
  const narrowed: Catalog = {
    ...catalog,
    spots: catalog.spots.filter((x) => ids.has(x.id)),
    recurring: catalog.recurring.filter((x) => ids.has(x.id)),
    annual: catalog.annual.filter((x) => ids.has(x.id)),
    events: catalog.events.filter((x) => ids.has(x.id)),
  };
  const stats = historyStats(env.history, today);
  const next = new Map<string, Scored>();
  for (const c of buildCandidates(narrowed, wholeDays(env, SAVED_DAYS), env)) {
    if (!ids.has(c.refId)) continue;
    const had = next.get(c.refId);
    const wx = windowWeather(env.forecast, c.date, c.suggestedStart, c.suggestedStart + Math.min(c.minutes, 180));
    const s = scoreCandidate(c, stats, wx, env.settings.foodLove, ids);
    if (!had || s.date < had.date || (s.date === had.date && startOf(s) < startOf(had))) next.set(c.refId, s);
  }
  const rank = (v: SavedView) => (v.next === null ? 3 : v.next.timely.lastChance ? 0 : v.idea.refType === "spot" || v.idea.refType === "template" ? 2 : 1);
  return live
    .map((idea) => ({ idea, next: next.get(idea.refId) ?? null }))
    .sort((a, b) => rank(a) - rank(b) || (a.next && b.next && rank(a) < 2 ? a.next.date.localeCompare(b.next.date) : 0) || b.idea.at.localeCompare(a.idea.at));
}

/** The one saved idea worth a line on the home screen: it is about to end, and that is true (the catalog says so). */
export function savedEnding(views: SavedView[], today: string): (SavedView & { next: Scored }) | null {
  for (const v of views) {
    if (v.next && v.next.timely.lastChance && v.next.timely.lastChanceLabel && daysBetween(today, v.next.date) <= ENDING_DAYS) return v as SavedView & { next: Scored };
  }
  return null;
}
