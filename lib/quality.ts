// The bar a food place has to clear to be in the jar (Blake, 2026-12-13: "ideally over 4.3
// on Google reviews", and it has to work the same way in every town). Pure rules, no network:
// `npm run ratings` (scripts/ratings.ts) does the asking and hands what it read to `judge`.
//
// Only the verdict and the day are ever kept. The rating and the review count belong to the
// service they came from, whose terms do not allow keeping them, so they pass through memory
// and are never written to a file, a log or a commit.
import type { Area, FoodBar, Kind, Quality, Spot } from "./schema";

/**
 * 4.3 from at least 50 reviews. Under 50 an average is mostly noise (one unhappy table moves
 * it), and over it the number has settled. A place open under six months cannot have 50 yet,
 * so it needs 20, and is marked "new" so the next check holds it to the full count once it is
 * old enough. A place already in is only dropped under 4.2, so a place that sits right on the
 * line does not come and go month to month.
 */
export const DEFAULT_FOOD_BAR: FoodBar = { minRating: 4.3, keepRating: 4.2, minReviews: 50, minReviewsNew: 20, newDays: 180 };

export function foodBar(area: Pick<Area, "foodBar">): FoodBar {
  return { ...DEFAULT_FOOD_BAR, ...area.foodBar };
}

/** The bar is for places where you eat or drink: every kind in the food group. */
export function isFoodPlace(spot: Pick<Spot, "kinds">, kinds: Kind[]): boolean {
  return spot.kinds.some((id) => kinds.find((k) => k.id === id)?.group === "food");
}

/** What the rating service said about one place, held in memory only. */
export interface Reading {
  rating: number | null;
  reviews: number | null;
  /** the service's own word for whether it is trading */
  status: "OPERATIONAL" | "CLOSED_TEMPORARILY" | "CLOSED_PERMANENTLY" | null;
}

export function judge(
  reading: Reading | null,
  bar: FoodBar,
  about: { openedDaysAgo: number | null; was: Quality["verdict"] | null },
): Quality["verdict"] {
  if (!reading) return "missing";
  if (reading.status === "CLOSED_PERMANENTLY" || reading.status === "CLOSED_TEMPORARILY") return "closed";
  if (reading.rating == null || reading.reviews == null) return "few";
  const isNew = about.openedDaysAgo != null && about.openedDaysAgo <= bar.newDays;
  if (reading.reviews < (isNew ? bar.minReviewsNew : bar.minReviews)) return "few";
  const alreadyIn = about.was === "pass" || about.was === "new";
  if (reading.rating < (alreadyIn ? bar.keepRating : bar.minRating)) return "below";
  return reading.reviews < bar.minReviews ? "new" : "pass";
}

/**
 * Whether the jar may offer the place. One that has not been looked at yet stays in, and so
 * does one the service could not find: the bar must never empty the jar because a check has
 * not run, and a place the service does not list is a question for a person, not a no.
 */
export function clearsBar(spot: Pick<Spot, "quality">): boolean {
  const v = spot.quality?.verdict;
  return v == null || v === "pass" || v === "new" || v === "missing";
}

/** Days after which a check is too old to lean on (`npm run validate` says so). */
export const QUALITY_STALE_DAYS = 75;

/** A place is looked at again once its last check is this old. Ratings move slowly; a month is plenty. */
export const RECHECK_DAYS = 30;

/** "2026-11" or "2026-11-01" as days before `today`, or null when the place gives no opening date. */
export function openedDaysAgo(opened: string | null | undefined, today: string): number | null {
  if (!opened) return null;
  const day = opened.length === 7 ? `${opened}-15` : opened;
  const ms = Date.parse(`${today}T12:00:00Z`) - Date.parse(`${day}T12:00:00Z`);
  return Number.isFinite(ms) ? Math.max(0, Math.round(ms / 86_400_000)) : null;
}

/**
 * Which places to look at in one run: never checked first, then the oldest check, and nothing
 * checked inside the last `RECHECK_DAYS`. `max` keeps a run inside the rating service's free
 * allowance however many areas there are: the rest wait for tomorrow's run.
 */
export function dueForCheck<T extends Pick<Spot, "id" | "quality">>(spots: T[], today: string, max: number): T[] {
  const age = (s: T) => (s.quality ? Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${s.quality.checked}T12:00:00Z`)) / 86_400_000) : Infinity);
  return spots
    .filter((s) => age(s) >= RECHECK_DAYS)
    .sort((a, b) => age(b) - age(a) || a.id.localeCompare(b.id))
    .slice(0, Math.max(0, max));
}

const plainName = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\([^)]*\)/g, " ") // our own asides: "(Chinatown crawl start)"
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(the|restaurant|cafe|kitchen|bar|and)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Whether the rating service's name for a place is the place we mean. Two shops on one block
 * can share a street address, so the id is only kept when the names agree: one inside the
 * other, or three words in four in common ("Blue Door Noodles" is not "Blue Door Hardware").
 */
export function sameName(ours: string, theirs: string): boolean {
  const a = plainName(ours);
  const b = plainName(theirs);
  if (!a || !b) return false;
  // One inside the other as whole words: "Oyo" is not inside "Arroyo".
  if (` ${a} `.includes(` ${b} `) || ` ${b} `.includes(` ${a} `)) return true;
  const wa = new Set(a.split(" "));
  const wb = new Set(b.split(" "));
  const shared = [...wa].filter((w) => wb.has(w)).length;
  return shared / Math.min(wa.size, wb.size) >= 0.75;
}
