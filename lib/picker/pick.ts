// One engine behind both buttons (PLAN.md section 8): filters narrow the pool,
// loosening kicks in when fewer than three ideas are left, then "Surprise us"
// draws one and "Show me 3" takes the best three.
import type { Catalog } from "../schema";
import { buildCandidates, windowsFor } from "./candidates";
import { BAND_MINUTES, widerBand, withinBand, type DistanceBand } from "./geo";
import { historyStats, scoreCandidate } from "./score";
import { pacific } from "./time";
import { RAIN_LIKELY_PCT, windowWeather } from "./weather";
import type { Candidate, DayWindow, Env, Filters, PickResult, Scored, Settings } from "./types";

export function defaultFilters(settings: Settings): Filters {
  return {
    when: settings.usualWhen,
    // "Tonight" already means this evening, so a usual time of day only applies to other days.
    timeOfDay: settings.usualWhen === "tonight" ? "auto" : settings.usualTime,
    timeAvailable: "any",
    distance: settings.distance,
    setting: "either",
    vibe: "any",
    budget: "usual",
    startFrom: "home",
    stack: "one",
  };
}

export const MIN_CHOICES = 3;
/** A neighbor area's ideas weigh this much in a draw, so a neighbor stays the exception in the jar. */
export const AWAY_WEIGHT = 0.3;
const FREE_STRETCH_USD = 15;

/** What has been loosened so far. Hard filters are never part of this. */
interface Relax {
  distanceSteps: number;
  weekend: boolean;
  settingEither: boolean;
  budget: boolean;
}

const NO_RELAX: Relax = { distanceSteps: 0, weekend: false, settingEither: false, budget: false };

function relaxedDistance(band: DistanceBand, steps: number): DistanceBand {
  let b = band;
  for (let i = 0; i < steps; i++) b = widerBand(b) ?? b;
  return b;
}

/** Budget ceiling in dollars for two; Infinity for splurge. */
export function budgetLimit(filters: Filters, settings: Settings): number {
  switch (filters.budget) {
    case "usual":
      return settings.budget;
    case "free":
      return 0;
    case "40":
      return 40;
    case "100":
      return 100;
    case "splurge":
      return Infinity;
  }
}

function fitsBudget(c: Candidate, filters: Filters, settings: Settings, stretched: boolean): boolean {
  const limit = budgetLimit(filters, settings);
  if (limit === Infinity) return true;
  // Free means it can be done for nothing: the low end of the estimate is zero.
  if (limit === 0) return c.cost.total[0] <= (stretched ? FREE_STRETCH_USD : 0);
  const mid = (c.cost.total[0] + c.cost.total[1]) / 2;
  return mid <= limit * (stretched ? 1.25 : 1);
}

export const TIME_LIMIT: Record<Filters["timeAvailable"], number> = { any: Infinity, "2h": 120, half: 300, full: Infinity };

interface Evaluation {
  scored: Scored[];
  windows: DayWindow[];
  filters: Filters;
  rainedOut: number;
  rainWarning: number | null;
}

function evaluate(catalog: Catalog, base: Filters, relax: Relax, env: Env): Evaluation {
  const f: Filters = { ...base };
  f.distance = relaxedDistance(base.distance, relax.distanceSteps);
  if (relax.settingEither) f.setting = "either";
  let keepDates: string[] = [];
  if (relax.weekend && (base.when === "tonight" || base.when === "tomorrow")) {
    keepDates = windowsFor(base, env).map((w) => w.ymd);
    f.when = "weekend";
  }
  const windows = windowsFor(f, env, keepDates);
  const today = pacific(env.now).ymd;
  const stats = historyStats(env.history, today);
  const saved = new Set(env.saved ?? []);
  const away = new Set(catalog.away);
  const limit = TIME_LIMIT[f.timeAvailable];

  let rainedOut = 0;
  let rainWarning: number | null = null;
  const best = new Map<string, Scored>();

  for (const c of buildCandidates(catalog, windows, env)) {
    if (c.driveMin !== null && !withinBand(c.driveMin, f.distance)) continue;
    if (f.setting === "inside" && c.setting === "outside") continue;
    if (f.setting === "outside" && c.setting === "inside") continue;
    if (f.vibe !== "any" && !c.vibes.includes(f.vibe)) continue;
    if (c.minutes > limit || c.minutes + 2 * (c.driveMin ?? 0) > limit + 60) continue;
    if (!fitsBudget(c, f, env.settings, relax.budget)) continue;

    const wx = windowWeather(env.forecast, c.date, c.suggestedStart, c.suggestedStart + Math.min(c.minutes, 180));
    if (wx && wx.rainPct >= RAIN_LIKELY_PCT && c.setting === "outside") {
      // Rain likely: outdoor ideas go, unless Outside was picked on purpose.
      if (f.setting !== "outside") {
        rainedOut++;
        continue;
      }
      rainWarning = Math.max(rainWarning ?? 0, wx.rainPct);
    }

    const scored0 = scoreCandidate(c, stats, wx, env.settings.foodLove, saved);
    // A neighbor's idea is a longer drive the two of you can still be offered, not the usual draw.
    const s = away.has(c.refId) ? { ...scored0, score: scored0.score * AWAY_WEIGHT } : scored0;
    // The same place can qualify on two days of a weekend: keep its better day.
    const key = `${c.refId}:${c.kind.id}`;
    const prev = best.get(key);
    if (!prev || s.score > prev.score) best.set(key, s);
  }

  const scored = [...best.values()].sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return { scored, windows, filters: f, rainedOut, rainWarning };
}

function distinctIdeas(list: Scored[]): number {
  return new Set(list.map((c) => c.refId)).size;
}

type Step = "distance" | "weekend" | "setting" | "budget";

function canApply(step: Step, base: Filters, relax: Relax): Relax | null {
  switch (step) {
    case "distance":
      return relaxedDistance(base.distance, relax.distanceSteps + 1) !== relaxedDistance(base.distance, relax.distanceSteps)
        ? { ...relax, distanceSteps: relax.distanceSteps + 1 }
        : null;
    case "weekend":
      return !relax.weekend && (base.when === "tonight" || base.when === "tomorrow") ? { ...relax, weekend: true } : null;
    case "setting":
      return !relax.settingEither && base.setting !== "either" ? { ...relax, settingEither: true } : null;
    case "budget":
      return !relax.budget && base.budget !== "splurge" ? { ...relax, budget: true } : null;
  }
}

function describe(base: Filters, relax: Relax, settings: Settings, hadNone: boolean): string[] {
  const notes: string[] = [];
  if (relax.distanceSteps > 0) {
    const from = BAND_MINUTES[base.distance];
    const to = BAND_MINUTES[relaxedDistance(base.distance, relax.distanceSteps)];
    notes.push(`${hadNone ? "Nothing" : "Not much"} within about ${from} min, showing up to ${to}.`);
  }
  if (relax.weekend) {
    notes.push(`${hadNone ? "Nothing fits" : "Slim pickings"} ${base.when === "tonight" ? "tonight" : "tomorrow"}, so the weekend is included.`);
  }
  if (relax.settingEither) {
    notes.push(base.setting === "inside" ? "Added outdoor ideas too." : "Added indoor ideas too.");
  }
  if (relax.budget) {
    const limit = budgetLimit(base, settings);
    notes.push(
      limit === 0
        ? `Not enough that is free, showing up to about $${FREE_STRETCH_USD}.`
        : `Stretched the budget to about $${Math.round(limit * 1.25)}.`,
    );
  }
  return notes;
}

/**
 * Loosening order: setting, then budget up 25%, then distance one band, then the
 * time window (tonight to the weekend, never for a picked date). Distance may widen
 * once more at the very end. Half an hour's drive is the default reach for every
 * kind of idea (Blake, 2026-12-13), so the drive grows only once the small changes
 * have not found three ideas. Anything that turned
 * out not to help is put back, so the note only names what really changed.
 */
export function runPicker(catalog: Catalog, base: Filters, env: Env): PickResult {
  let relax: Relax = NO_RELAX;
  let ev = evaluate(catalog, base, relax, env);
  const initialCount = distinctIdeas(ev.scored);

  const order: Step[] = ["setting", "budget", "distance", "weekend", "distance"];
  for (const step of order) {
    if (distinctIdeas(ev.scored) >= MIN_CHOICES) break;
    const next = canApply(step, base, relax);
    if (!next) continue;
    relax = next;
    ev = evaluate(catalog, base, relax, env);
  }

  if (relax !== NO_RELAX) {
    const undo: ((r: Relax) => Relax | null)[] = [
      (r) => (r.budget ? { ...r, budget: false } : null),
      (r) => (r.settingEither ? { ...r, settingEither: false } : null),
      (r) => (r.weekend ? { ...r, weekend: false } : null),
      (r) => (r.distanceSteps > 0 ? { ...r, distanceSteps: r.distanceSteps - 1 } : null),
      (r) => (r.distanceSteps > 0 ? { ...r, distanceSteps: r.distanceSteps - 1 } : null),
    ];
    for (const u of undo) {
      const tighter = u(relax);
      if (!tighter) continue;
      const trial = evaluate(catalog, base, tighter, env);
      if (distinctIdeas(trial.scored) >= distinctIdeas(ev.scored)) {
        relax = tighter;
        ev = trial;
      }
    }
  }

  const notes = describe(base, relax, env.settings, initialCount === 0);
  if (ev.rainedOut > 0 && ev.filters.setting !== "outside") notes.push("Rain is likely, so outdoor ideas are left out.");
  const warnings: string[] = [];
  if (ev.rainWarning !== null) warnings.push(`Rain is likely (${ev.rainWarning}% chance). These are still outdoors, as you asked.`);

  return { candidates: ev.scored, notes, warnings, filters: ev.filters, windows: ev.windows };
}

// ---- the two buttons ----------------------------------------------------------

function weightedPick<T>(items: T[], weight: (t: T) => number, rng: () => number): T | null {
  const total = items.reduce((sum, t) => sum + weight(t), 0);
  if (items.length === 0 || total <= 0) return items[0] ?? null;
  let r = rng() * total;
  for (const t of items) {
    r -= weight(t);
    if (r <= 0) return t;
  }
  return items[items.length - 1];
}

/** How many of a kind's ideas count toward its odds of being drawn. */
const KIND_WEIGHT_TOP = 3;

/**
 * Surprise us: draw a kind first, then one idea of that kind, each in proportion
 * to score. A kind's weight is the sum of its three best scores, not of all of
 * them, so forty brunch spots cannot crowd out everything else (section 3).
 */
export function drawSurprise(
  candidates: Scored[],
  rng: () => number,
  exclude: { refIds?: Set<string>; kindIds?: Set<string> } = {},
): Scored | null {
  let pool = candidates.filter((c) => !exclude.refIds?.has(c.refId));
  const otherKinds = pool.filter((c) => !exclude.kindIds?.has(c.kind.id));
  if (otherKinds.length > 0) pool = otherKinds; // a reroll should feel like a different idea
  if (pool.length === 0) return null;

  const byKind = new Map<string, Scored[]>();
  for (const c of pool) {
    const list = byKind.get(c.kind.id);
    if (list) list.push(c);
    else byKind.set(c.kind.id, [c]);
  }
  const groups = [...byKind.values()];
  const kindWeight = (list: Scored[]) =>
    [...list]
      .sort((a, b) => b.score - a.score)
      .slice(0, KIND_WEIGHT_TOP)
      .reduce((sum, c) => sum + c.score, 0);
  const kind = weightedPick(groups, kindWeight, rng);
  return kind ? weightedPick(kind, (c) => c.score, rng) : null;
}

/** Show me 3: the best fits, each a different kind of thing. Near-ties are shuffled a little. */
export function topThree(candidates: Scored[], rng: () => number): Scored[] {
  const ranked = candidates
    .map((c) => ({ c, key: c.score + rng() * 0.25 }))
    .sort((a, b) => b.key - a.key)
    .map((x) => x.c);
  const out: Scored[] = [];
  const taken = (c: Scored) => out.some((o) => o.refId === c.refId);
  // First try three different groups, then three different kinds, then anything left.
  for (const sameAs of [
    (a: Scored, b: Scored) => a.kind.group === b.kind.group || a.kind.id === b.kind.id,
    (a: Scored, b: Scored) => a.kind.id === b.kind.id,
    () => false,
  ]) {
    for (const c of ranked) {
      if (out.length >= 3) break;
      if (taken(c) || out.some((o) => sameAs(o, c))) continue;
      out.push(c);
    }
  }
  return out;
}
