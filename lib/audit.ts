// The quality audit of one area: pure rules over its data, no network. `npm run area:audit`
// (scripts/audit-area.ts) loads an area and prints this; the gates decide whether an area is
// good enough to hand to someone, and the findings say what a person should look at.
//
// What it measures, and why each matters for a date picked off a phone:
//  - completeness: hours, price, address, a tip, and for hikes the route. A missing fact is a
//    card that says "check the listing", which is honest but weaker.
//  - sources: how many places were picked on an editorial signal (a guide, the local paper, the
//    visitor bureau) rather than found on their own site. Selection quality lives here.
//  - the week: on each evening, how many dinners and how many other things are open within half
//    an hour of the area's square. A city can have 200 places and nothing to do on a Tuesday night.
//  - the calendar: what repeats, what is dated, what has gone stale.
//  - the measurements that live in quality.json: the last link check and the last fact check.
import { inBox } from "./area";
import { isFoodPlace, sameName } from "./quality";
import { estimateDrive, kmBetween, paceFor, type DrivePace } from "./picker/geo";
import { openSpans } from "./picker/hours";
import { addDays, daysBetween, fallbackSun, weekdayOf } from "./picker/time";
import type { Annual, Area, DatedEvent, Dropped, Kind, QualityFile, Recurring, Spot } from "./schema";

export type AuditSpot = Spot & { file: string };

export interface AuditInput {
  area: Area;
  kinds: Kind[];
  spots: AuditSpot[];
  recurring: Recurring[];
  annual: Annual[];
  events: DatedEvent[];
  feeds: { id: string; enabled: boolean; use: string }[];
  dropped: Dropped[];
  quality: QualityFile;
  today: string;
}

export interface Finding {
  /** fix: wrong or broken. look: a person should decide. */
  level: "fix" | "look";
  id: string;
  what: string;
}

export interface Gate {
  name: string;
  pass: boolean;
  detail: string;
}

export interface WeekRow {
  ymd: string;
  day: string;
  /** places to eat open at 7pm and for an hour after */
  dinner: number;
  /** something else to do that evening: a place open at 7:30, a repeating event, a dated one */
  evening: number;
  /** outdoors in daylight, open at 11 */
  daytimeOutdoors: number;
}

export interface Audit {
  counts: { places: number; food: number; outdoors: number; other: number; rules: number; annualDated: number; events: number; feeds: number; dropped: number };
  completeness: Record<"hours" | "price" | "address" | "tips" | "cuisine" | "trail" | "view", { have: number; of: number }>;
  /** food and drink, by where it was found: independent press and guides, directories, its own site, other */
  sources: { tiers: Record<SourceTier, number>; of: number; top: [string, number][] };
  reach: { within30: number; within60: number; beyond60: string[] };
  priceTiers: Record<"under 40" | "40 to 80" | "80 to 130" | "over 130" | "free" | "not known", number>;
  cuisines: { families: number; top: [string, number][] };
  week: WeekRow[];
  calendar: { recurringActive: number; recurringPaused: number; annualDated: number; annualWaiting: number; events14: number };
  findings: Finding[];
  gates: Gate[];
}

/** What the gates ask, in one place, so a change of bar is a change here. */
export const GATES = {
  /** of places that keep walk-in hours */
  hoursKnown: 0.85,
  /**
   * Of places to eat and drink: picked by the independent press or a guide, or (once the rating key
   * exists) cleared by the rating bar. Directories do not count. A small town's paper covers less, so
   * the bar is a third, not a half.
   */
  foodPicked: 0.33,
  /** on every evening of the week, within half an hour */
  dinnersEachEvening: 8,
  eveningThingsEachNight: 3,
  /** on Saturday and Sunday */
  daytimeOutdoors: 8,
  /**
   * The fact check, per entry: an entry is wrong if any fact on it is wrong or the place has closed.
   * At least this many random entries, and the exact one-sided 95% upper bound on the share of wrong
   * entries under this. With 51 entries that means none wrong; a wrong one means fixing it, looking
   * for the same mistake across the list, and checking a fresh round of 51 (npm run area:factcheck --
   * <id> sample --more 51), which is judged on its own.
   */
  factCheckEntries: 51,
  factCheckErrorUpper: 0.06,
  /** days after which a measurement (a link check, a fact check) is too old to lean on */
  measuredWithinDays: 120,
  /** days after which a place's facts should be read again: hours and whether it is open go stale first */
  reverifyDays: 180,
} as const;

const DAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MEAL_KINDS = new Set(["dinner-out", "new-restaurant", "cheap-eats-crawl", "food-truck-night", "brunch"]);
/**
 * Guides with published standards (anonymous visits, no paid inclusion) whose pick counts as an
 * editorial signal in any area. An area adds its own local press in area.json (`press`).
 */
export const GUIDES = ["guide.michelin.com", "theinfatuation.com", "eater.com", "timeout.com", "atlasobscura.com", "sfchronicle.com", "nytimes.com", "latimes.com", "sunset.com"];
/** Directories: they list members or everything in town. Useful to find places, not a sign of quality. */
const DIRECTORY = /(^|\.)(visit|discover|explore|go)[a-z-]*\.|downtown|chamber|tourism|(^|\.)ca\.gov$|\.gov$|\.ca\.us$|(^|\.)city[a-z]*\.|wine\.org$|lvwine\.org$|funcheap|eventbrite|ticketmaster|yelp|tripadvisor/i;

export type SourceTier = "press" | "directory" | "own site" | "other";

/** What kind of source a place was found through. */
export function sourceTier(spot: Pick<Spot, "url" | "sourceUrl">, press: string[] = []): SourceTier {
  const own = host(spot.url);
  const from = host(spot.sourceUrl);
  if (!from || from === own) return "own site";
  const matches = (h: string) => from === h || from.endsWith(`.${h}`);
  if (GUIDES.some(matches) || press.some(matches)) return "press";
  if (DIRECTORY.test(from)) return "directory";
  return "other";
}

/** Booking and ordering platforms: a page there is not the place's own site. */
const PLATFORMS = /(^|\.)(toasttab|order\.online|square\.site|squareup|ticketspice|eventbrite|resy|opentable|tock|exploretock|yelp|facebook|instagram|linktr\.ee|doordash|ubereats|grubhub|clover)\./i;

const host = (u: string | null | undefined): string | null => {
  try {
    return u ? new URL(u).host.replace(/^www\./, "") : null;
  } catch {
    return null;
  }
};
const pct = (n: number, of: number) => (of === 0 ? 1 : n / of);

/** Is a place open at this minute on this day? Unknown hours count as not known, never as open. */
function openAt(spot: Spot, ymd: string, minute: number, stay: number): boolean | null {
  const spans = openSpans(spot.hours, ymd, weekdayOf(ymd), fallbackSun(ymd));
  if (spans === null) return null;
  return spans.some(([o, c]) => o <= minute && c >= minute + stay);
}

export function auditArea(input: AuditInput): Audit {
  const { area, kinds, spots, recurring, annual, events, today } = input;
  const group = (id: string) => kinds.find((k) => k.id === id)?.group;
  const active = spots.filter((s) => s.status === "active");
  const food = active.filter((s) => isFoodPlace(s, kinds));
  const outdoors = active.filter((s) => s.kinds.some((k) => group(k) === "outdoors"));
  const hikes = active.filter((s) => s.kinds.some((k) => k === "hike-short" || k === "hike-big"));
  const views = active.filter((s) => s.kinds.some((k) => k === "sunset-spot" || k === "sunrise-spot"));
  const pace: DrivePace = paceFor(area);
  const minutesTo = (p: { lat: number; lng: number }) => estimateDrive(area.start, p, pace).minutes;
  const near = (p: { lat?: number | null; lng?: number | null }) => typeof p.lat === "number" && typeof p.lng === "number" && minutesTo({ lat: p.lat, lng: p.lng }) <= 32;
  const findings: Finding[] = [];

  // ---- completeness
  const walkIn = active.filter((s) => !s.noFixedHours);
  const completeness: Audit["completeness"] = {
    hours: { have: walkIn.filter((s) => s.hours).length, of: walkIn.length },
    price: { have: active.filter((s) => s.costForTwo !== null && s.costForTwo !== undefined).length, of: active.length },
    address: { have: active.filter((s) => s.address).length, of: active.length },
    tips: { have: active.filter((s) => s.tips).length, of: active.length },
    cuisine: { have: food.filter((s) => s.cuisine).length, of: food.length },
    trail: { have: hikes.filter((s) => s.trail?.miles).length, of: hikes.length },
    view: { have: views.filter((s) => s.view).length, of: views.length },
  };

  // ---- sources: where each place to eat and drink was found
  const press = area.press ?? [];
  const tiers: Record<SourceTier, number> = { press: 0, directory: 0, "own site": 0, other: 0 };
  const tally = new Map<string, number>();
  for (const s of food) {
    const t = sourceTier(s, press);
    tiers[t]++;
    if (t === "press") tally.set(host(s.sourceUrl)!, (tally.get(host(s.sourceUrl)!) ?? 0) + 1);
  }
  // A place cleared by the rating bar counts as picked too (lib/quality.ts).
  const picked = food.filter((s) => sourceTier(s, press) === "press" || s.quality?.verdict === "pass" || s.quality?.verdict === "new").length;
  const sources = { tiers, of: food.length, top: [...tally.entries()].sort((x, y) => y[1] - x[1]).slice(0, 8) };

  // ---- reach
  const located = active.filter((s) => typeof s.lat === "number");
  const beyond60 = located.filter((s) => minutesTo(s) > 62).map((s) => s.id);
  const reach = { within30: located.filter((s) => minutesTo(s) <= 32).length, within60: located.filter((s) => minutesTo(s) <= 62).length, beyond60 };

  // ---- price tiers
  const priceTiers: Audit["priceTiers"] = { "under 40": 0, "40 to 80": 0, "80 to 130": 0, "over 130": 0, free: 0, "not known": 0 };
  for (const s of food) {
    const c = s.costForTwo;
    if (c === "free") priceTiers.free++;
    else if (!c) priceTiers["not known"]++;
    else {
      const mid = (c[0] + c[1]) / 2;
      priceTiers[mid < 40 ? "under 40" : mid <= 80 ? "40 to 80" : mid <= 130 ? "80 to 130" : "over 130"]++;
    }
  }

  // ---- cuisines
  const fam = new Map<string, number>();
  for (const s of food) fam.set(s.cuisineFamily ?? "(none)", (fam.get(s.cuisineFamily ?? "(none)") ?? 0) + 1);
  const cuisines = { families: [...fam.keys()].filter((k) => k !== "(none)").length, top: [...fam.entries()].sort((x, y) => y[1] - x[1]).slice(0, 6) };

  // ---- the week ahead, from tomorrow
  const week: WeekRow[] = [];
  for (let i = 1; i <= 7; i++) {
    const ymd = addDays(today, i);
    const wd = weekdayOf(ymd);
    const dinner = active.filter((s) => near(s) && s.kinds.some((k) => MEAL_KINDS.has(k) && k !== "brunch") && openAt(s, ymd, 19 * 60, 60)).length;
    const placesEvening = active.filter((s) => near(s) && !isFoodPlace(s, kinds) && !s.kinds.some((k) => group(k) === "outdoors") && openAt(s, ymd, 19 * 60 + 30, 60)).length;
    const rulesEvening = recurring.filter((r) => {
      if (r.status !== "active" || !near(r) || !r.startTime) return false;
      const start = Number(r.startTime.slice(0, 2)) * 60 + Number(r.startTime.slice(3));
      return start >= 17 * 60 && start <= 21 * 60 && occursOn(r, ymd);
    }).length;
    const eventsEvening = events.filter((e) => e.occurrences.some((o) => o.start.slice(0, 10) === ymd || localDay(o.start) === ymd)).length;
    const daytimeOutdoors = outdoors.filter((s) => near(s) && openAt(s, ymd, 11 * 60, 90)).length;
    week.push({ ymd, day: DAY[wd], dinner, evening: placesEvening + rulesEvening + eventsEvening, daytimeOutdoors });
  }

  // ---- calendar
  const in14 = addDays(today, 14);
  const calendar = {
    recurringActive: recurring.filter((r) => r.status === "active").length,
    recurringPaused: recurring.filter((r) => r.status === "paused").length,
    annualDated: annual.filter((r) => r.status === "active" && r.nextDates && (r.nextDates.end ?? r.nextDates.start) >= today).length,
    annualWaiting: annual.filter((r) => !r.nextDates).length,
    events14: events.filter((e) => e.occurrences.some((o) => localDay(o.start) >= today && localDay(o.start) <= in14)).length,
  };
  for (const r of annual) {
    if (r.nextDates && (r.nextDates.end ?? r.nextDates.start) < today) findings.push({ level: "fix", id: r.id, what: `its dates (${r.nextDates.start}) are over: set nextDates to the next edition, or null until it is announced` });
  }

  // ---- findings, place by place
  const seenUrl = new Map<string, string>();
  for (let i = 0; i < active.length; i++) {
    const s = active[i];
    // The same place twice: names that agree and points within 150 m of each other (how place data
    // is matched elsewhere: a name alone confuses "Grand Lake Theater" with "Grand Lake Kitchen").
    for (let j = i + 1; j < active.length; j++) {
      const t = active[j];
      if (!sameName(s.name, t.name)) continue;
      const close = typeof s.lat === "number" && typeof t.lat === "number" ? kmBetween(s, t) <= 0.15 : s.city === t.city;
      if (close) findings.push({ level: "fix", id: s.id, what: `looks like the same place as ${t.id} (${t.file})` });
    }
    // Two places on one official page. A park's page stands for several outings, which is fine;
    // a restaurant or a venue on another's page usually means its own site was not found.
    const outside = (x: Spot) => x.kinds.some((k) => group(k) === "outdoors");
    const page = s.url.replace(/\/$/, "").toLowerCase();
    const before = seenUrl.get(page);
    const other = before ? active.find((x) => x.id === before)! : null;
    if (other && !outside(s) && !outside(other) && !sameName(s.name, other.name)) findings.push({ level: "look", id: s.id, what: `shares its official page with ${before}: is that page really this place's own?` });
    seenUrl.set(page, s.id);
    if (PLATFORMS.test(host(s.url) ?? "")) findings.push({ level: "look", id: s.id, what: `its url is a booking or social platform (${host(s.url)}), not its own site` });
    if (s.hours?.note && /disagree|two schedules|two sets|conflict|also says|both say|inconsistent|unclear/i.test(s.hours.note)) findings.push({ level: "look", id: s.id, what: `its own site gives two sets of hours: "${s.hours.note}"` });
    if (s.hours?.until && s.hours.until < addDays(today, 21)) findings.push({ level: "look", id: s.id, what: `its hours run out on ${s.hours.until}: read the page again then` });
    if (daysBetween(s.lastVerified, today) > GATES.reverifyDays) findings.push({ level: "look", id: s.id, what: `last read ${s.lastVerified}, over ${GATES.reverifyDays} days ago: read its page again` });
    if (s.opened && sourceTier(s, press) !== "press") findings.push({ level: "look", id: s.id, what: "says when it opened but names no paper or guide that says so" });
    if (typeof s.lat === "number" && !inBox(area, { lat: s.lat, lng: s.lng })) findings.push({ level: "fix", id: s.id, what: "is outside the area's box" });
  }
  // A place that is only open on set days belongs in the calendar, not among the places. (An event
  // at a place with its own walk-in hours, music at a winery, is both, and fine.)
  for (const s of active) {
    if (s.hours) continue;
    for (const r of [...recurring, ...annual]) if (sameName(s.name, r.name) && s.city === r.city) findings.push({ level: "look", id: s.id, what: `has no walk-in hours and is also a calendar entry (${r.id}): keep one` });
  }
  for (const id of beyond60) findings.push({ level: "look", id, what: "is over an hour's drive from the area's square" });

  // ---- gates
  const q = input.quality;
  const fresh = (d: string | undefined) => Boolean(d) && daysBetween(d!, today) <= GATES.measuredWithinDays;
  const weakEvenings = week.filter((w) => w.dinner < GATES.dinnersEachEvening || w.evening < GATES.eveningThingsEachNight);
  // A dead page whose entry has since been taken out no longer counts against the area.
  const listed = new Set([...spots, ...recurring, ...annual].map((x) => x.id));
  const dead = (q.links?.dead ?? []).filter((id) => listed.has(id));
  const weekend = week.filter((w) => w.day === "Saturday" || w.day === "Sunday");
  const gates: Gate[] = [
    {
      name: "Every official page answered",
      pass: Boolean(q.links && fresh(q.links.checked) && dead.length === 0),
      detail: q.links ? `${q.links.ok} of ${q.links.opened} answered, ${q.links.refused} refused scripts, ${dead.length} dead${dead.length < q.links.dead.length ? ` (${q.links.dead.length - dead.length} more since taken out)` : ""} (checked ${q.links.checked})` : "not checked yet: npm run links:check",
    },
    {
      name: "Facts hold up under an independent check",
      pass: Boolean(q.factCheck && fresh(q.factCheck.checked) && q.factCheck.entries >= GATES.factCheckEntries && q.factCheck.errorUpper95 <= GATES.factCheckErrorUpper && q.factCheck.closed.length === 0),
      detail: q.factCheck
        ? `${q.factCheck.entries} random entries checked, ${q.factCheck.wrongEntries} wrong (${q.factCheck.wrong} of ${q.factCheck.claims} facts, ${q.factCheck.closed.length} closed); wrong entries under ${(q.factCheck.errorUpper95 * 100).toFixed(1)}% with 95% confidence, needs ${GATES.factCheckEntries}+ entries and under ${GATES.factCheckErrorUpper * 100}% (checked ${q.factCheck.checked})`
        : "not checked yet: npm run area:factcheck",
    },
    { name: "No place listed twice", pass: !findings.some((f) => /same place as/.test(f.what)), detail: `${findings.filter((f) => /same place as/.test(f.what)).length} pair(s)` },
    { name: "Opening hours known", pass: pct(completeness.hours.have, completeness.hours.of) >= GATES.hoursKnown, detail: `${completeness.hours.have} of ${completeness.hours.of} places with walk-in hours` },
    {
      name: "Food picked by the press or the rating bar",
      pass: pct(picked, sources.of) >= GATES.foodPicked,
      detail: `${picked} of ${sources.of} places to eat and drink (${sources.tiers.press} named by the press or a guide; ${sources.tiers.directory} only in a directory, ${sources.tiers["own site"]} only on their own site)`,
    },
    {
      name: "Something good every evening",
      pass: weakEvenings.length === 0,
      detail: weakEvenings.length === 0 ? `every evening has ${GATES.dinnersEachEvening}+ dinners and ${GATES.eveningThingsEachNight}+ other things within 30 min` : `short on ${weakEvenings.map((w) => `${w.day} (${w.dinner} dinners, ${w.evening} other)`).join(", ")}`,
    },
    {
      name: "Weekend daytime outdoors",
      pass: weekend.every((w) => w.daytimeOutdoors >= GATES.daytimeOutdoors),
      detail: weekend.map((w) => `${w.day} ${w.daytimeOutdoors}`).join(", ") + " within 30 min",
    },
    { name: "No calendar entry with past dates", pass: !findings.some((f) => /dates .* are over/.test(f.what)), detail: `${findings.filter((f) => /are over/.test(f.what)).length} stale` },
  ];

  return {
    counts: {
      places: active.length,
      food: food.length,
      outdoors: outdoors.length,
      other: active.length - food.length - outdoors.length,
      rules: recurring.length + annual.length,
      annualDated: calendar.annualDated,
      events: events.length,
      feeds: input.feeds.filter((f) => f.enabled && f.use === "events").length,
      dropped: input.dropped.length,
    },
    completeness,
    sources,
    reach,
    priceTiers,
    cuisines,
    week,
    calendar,
    findings,
    gates,
  };
}

/** The Pacific day an event's ISO start falls on. */
function localDay(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

/** Does a repeating rule happen on this day? (The picker's own rule, without the catalog around it.) */
function occursOn(rule: Recurring, ymd: string): boolean {
  if (rule.exceptions.includes(ymd)) return false;
  const month = Number(ymd.slice(5, 7));
  if (rule.monthsOff.includes(month)) return false;
  const md = ymd.slice(5);
  if (rule.seasonStart && rule.seasonEnd) {
    const inside = rule.seasonStart <= rule.seasonEnd ? md >= rule.seasonStart && md <= rule.seasonEnd : md >= rule.seasonStart || md <= rule.seasonEnd;
    if (!inside) return false;
  }
  const wd = weekdayOf(ymd);
  if (rule.pattern.weekday !== wd) return false;
  if (rule.pattern.type === "weekly") return true;
  const day = Number(ymd.slice(8, 10));
  const nth = Math.ceil(day / 7);
  if (rule.pattern.nth === -1) return Number(addDays(ymd, 7).slice(8, 10)) < day;
  return nth === rule.pattern.nth;
}

/**
 * The exact one-sided upper bound (Clopper-Pearson) on a rate seen as `bad` out of `n`: the
 * largest true rate that would still show this few bad ones at least 5% of the time.
 */
export function exactUpper(bad: number, n: number, alpha = 0.05): number {
  if (n === 0) return 1;
  if (bad >= n) return 1;
  // P(X <= bad | n, p), decreasing in p: find p where it equals alpha.
  const cdf = (p: number) => {
    let sum = 0;
    let term = Math.pow(1 - p, n);
    for (let k = 0; k <= bad; k++) {
      sum += term;
      term = (term * (n - k) * p) / ((k + 1) * (1 - p));
    }
    return sum;
  };
  let lo = bad / n;
  let hi = 1;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (cdf(mid) > alpha) lo = mid;
    else hi = mid;
  }
  return hi;
}

/** Wilson score interval: the 95% upper bound on a rate seen as `bad` out of `n`. */
export function wilsonUpper(bad: number, n: number, z = 1.96): number {
  if (n === 0) return 1;
  const p = bad / n;
  const d = 1 + (z * z) / n;
  const centre = p + (z * z) / (2 * n);
  const spread = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return Math.min(1, (centre + spread) / d);
}
