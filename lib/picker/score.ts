// The score from PLAN.md section 8, and the one reason line shown on a card.
import type { Group } from "../schema";
import { COLD_EVENING_F, RAIN_LIKELY_PCT, WINDY_MPH, type WindowWx } from "./weather";
import type { Candidate, DateEntry, Scored } from "./types";

export interface HistoryStats {
  hasHistory: boolean;
  kindsDone: Set<string>;
  refsDone: Set<string>;
  again: Map<string, number>;
  nope: Map<string, number>;
  /** groups of the last two dates */
  lastGroups: Group[];
}

/** A date counts as done once its day has arrived, rated or not. */
export function historyStats(history: DateEntry[], today: string): HistoryStats {
  const done = history.filter((h) => h.date <= today).sort((a, b) => b.date.localeCompare(a.date));
  const again = new Map<string, number>();
  const nope = new Map<string, number>();
  for (const h of done) {
    if (h.rating === "again") again.set(h.kindId, (again.get(h.kindId) ?? 0) + 1);
    if (h.rating === "nope") nope.set(h.kindId, (nope.get(h.kindId) ?? 0) + 1);
  }
  return {
    hasHistory: done.length > 0,
    kindsDone: new Set(done.map((h) => h.kindId)),
    refsDone: new Set(done.map((h) => h.refId)),
    again,
    nope,
    lastGroups: done.slice(0, 2).map((h) => h.group),
  };
}

function openedLabel(days: number): string {
  const weeks = Math.round(days / 7);
  if (weeks <= 1) return "Just opened";
  if (weeks < 9) return `Opened about ${weeks} weeks ago`;
  return `Opened about ${Math.round(days / 30)} months ago`;
}

const FRESH_OPENING_DAYS = 120;

export function scoreCandidate(c: Candidate, stats: HistoryStats, wx: WindowWx | null, foodLove: string[] = [], saved: ReadonlySet<string> | null = null): Scored {
  let score = 1;

  // saved for later: the two of you already said you want this one. A lean, not a promise.
  const wanted = saved !== null && saved.has(c.refId);
  if (wanted) score += 0.7;

  // taste: food the two of us said we love (Settings)
  const loved = c.cuisineFamily !== null && foodLove.includes(c.cuisineFamily);
  if (loved) score += 0.5;

  // novelty: new and exciting beats pleasant and familiar (Aron and colleagues)
  const newKind = !stats.kindsDone.has(c.kind.id);
  const newPlace = c.type !== "template" && !stats.refsDone.has(c.refId);
  if (newKind) score += 1.0;
  if (newPlace) score += 0.5;

  // freshness
  const opened = c.fresh.openedDaysAgo;
  const freshOpening = opened !== null && opened <= FRESH_OPENING_DAYS;
  if (c.fresh.justAdded || freshOpening) score += 0.5;

  // timeliness
  if (c.timely.lastChance) score += 0.6;
  else if (c.timely.inSeason) score += 0.3;

  // match (+0.8 when both swiped yes) arrives with Swipe together, milestone 7

  // affinity
  const again = stats.again.get(c.kind.id) ?? 0;
  const nope = stats.nope.get(c.kind.id) ?? 0;
  score += 0.3 * again - 0.5 * nope;

  // variety
  if (stats.lastGroups.includes(c.kind.group)) score *= 0.5;

  // weather: a cold or windy evening makes outdoor and sunset ideas less likely, not impossible
  const outdoors = c.setting === "outside";
  const evening = c.suggestedStart >= 16 * 60 || c.kind.id === "sunset-spot";
  const rough = wx !== null && (wx.windMph > WINDY_MPH || (evening && wx.lowF < COLD_EVENING_F));
  if (outdoors && rough) score *= 0.6;

  score = Math.max(0.05, score);

  // Only a reason that is true of this idea right now. With none, the card
  // shows no reason line (the kind's blurb can be wrong for a given place).
  let reason: string | null;
  if (c.timely.lastChance && c.timely.lastChanceLabel) reason = c.timely.lastChanceLabel;
  else if (wanted) reason = "You saved this one";
  else if (c.fresh.justAdded) reason = "Just added";
  else if (freshOpening) reason = openedLabel(opened);
  else if (loved) reason = "Food you said you love";
  else if (c.type === "recurring" && c.timely.inSeason) reason = "Only happens once a month";
  else if (c.type === "annual") reason = "On now, this season only";
  else if (again > 0) reason = "You said again to this kind of date";
  else if (stats.hasHistory && newKind) reason = "A kind of date you have not tried yet";
  else if (stats.hasHistory && newPlace) reason = "New to you";
  else if (c.timely.inSeason) reason = "In season now";
  else if (c.kind.id === "sunset-spot" && wx && wx.rainPct < 20) reason = "Dry skies for sunset";
  else if (wx && wx.rainPct >= RAIN_LIKELY_PCT && c.setting === "inside") reason = "A good one for a rainy day";
  else reason = null;

  return { ...c, score, reason };
}
