// A second stop for a date that is already locked in (Our dates). The plan only
// remembers what it needs to be shown, so the idea behind it is built again from
// the catalog for its own day, and the usual rules then say what fits beside it.
import type { Catalog } from "../schema";
import { buildCandidates, windowsFor } from "./candidates";
import { addSlots, type AddSlot } from "./pair";
import { historyStats, scoreCandidate } from "./score";
import { pacific } from "./time";
import type { DateEntry, Env, Filters, Scored } from "./types";
import { windowWeather } from "./weather";

/**
 * What can be added to a plan still ahead, grouped the way the card groups it.
 * Null when the idea can no longer be built: its day has passed, it has already
 * started, or the catalog dropped it. Then there is nothing honest to offer.
 */
export function planSlots(d: DateEntry, catalog: Catalog, env: Env, base: Filters): { main: Scored; slots: AddSlot[] } | null {
  const today = pacific(env.now).ymd;
  if (d.ask || d.status === "done" || d.date < today) return null;
  // The plan itself must not count as "done lately", or its own idea would not be built.
  const quiet: Env = { ...env, history: env.history.filter((h) => h.id !== d.id) };
  // The same day and the same stretch of it: a plan made for an evening stays an evening.
  const filters: Filters = { ...base, when: "date", date: d.date, timeOfDay: d.evening ? "evening" : "auto", timeAvailable: "any", stack: "one" };
  const windows = windowsFor(filters, quiet).filter((w) => w.ymd === d.date);
  if (windows.length === 0) return null;
  const stats = historyStats(quiet.history, today);
  const saved = new Set(env.saved ?? []);
  const scored = buildCandidates(catalog, windows, quiet).map((c) => {
    const wx = windowWeather(env.forecast, c.date, c.suggestedStart, c.suggestedStart + Math.min(c.minutes, 180));
    return scoreCandidate(c, stats, wx, env.settings.foodLove, saved);
  });
  const same = scored.filter((c) => c.type === d.refType && c.refId === d.refId);
  // Two showings on one day: the one that was locked in.
  const main = same.find((c) => (c.flags.timeUnknown ? null : c.startMin) === d.startMin) ?? same[0];
  if (!main) return null;
  return {
    main,
    slots: addSlots(
      main,
      catalog,
      quiet,
      filters,
      scored.filter((c) => c !== main),
    ),
  };
}
