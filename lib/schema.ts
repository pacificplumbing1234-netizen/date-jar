// The catalog's shape (PLAN.md section 3). Every data file is validated against
// these schemas in CI (`npm run validate`), and the types below are inferred
// from them so the two can never drift apart.
import { z } from "zod";

export const VIBES = ["cozy", "active", "adventurous", "romantic", "social", "chill"] as const;
export const GROUPS = [
  "outdoors",
  "food",
  "culture",
  "active",
  "events",
  "home",
  "micro-adventure",
] as const;
export const SETTINGS = ["inside", "outside", "either"] as const;
export const TIMES_OF_DAY = ["morning", "midday", "afternoon", "evening", "night"] as const;
export const SEASONS = ["winter", "spring", "summer", "fall"] as const;
/**
 * Broad families of food and drink, for "food we love" and "food we skip" in
 * Settings. One per place, read off its own `cuisine` wording. Settings only
 * lists the families the catalog actually has.
 */
export const CUISINE_FAMILIES = [
  "african",
  "american",
  "bakery-dessert",
  "chinese",
  "european",
  "french",
  "himalayan",
  "indian",
  "japanese",
  "korean",
  "lao-thai",
  "mediterranean",
  "mexican-latin",
  "pizza-italian",
  "seafood",
  "southeast-asian",
  "tea",
  "vietnamese",
  "wine-drinks",
] as const;
export type CuisineFamily = (typeof CUISINE_FAMILIES)[number];
export const CUISINE_LABEL: Record<CuisineFamily, string> = {
  african: "Ethiopian and African",
  american: "American, diners and delis",
  "bakery-dessert": "Bakery and dessert",
  chinese: "Chinese",
  european: "British, German and European",
  french: "French",
  himalayan: "Himalayan",
  indian: "Indian",
  japanese: "Japanese",
  korean: "Korean",
  "lao-thai": "Lao and Thai",
  mediterranean: "Turkish and Mediterranean",
  "mexican-latin": "Mexican, Latin and Caribbean",
  "pizza-italian": "Pizza and Italian",
  seafood: "Seafood",
  "southeast-asian": "Burmese, Filipino and Southeast Asian",
  tea: "Afternoon tea",
  vietnamese: "Vietnamese",
  "wine-drinks": "Wine and drinks",
};

/** House rule: no em or en dashes in anything a person reads. */
const text = z
  .string()
  .min(1)
  .refine((s) => !/[\u2012-\u2015]/.test(s), "no em or en dashes");
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD");
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "HH:MM, 24 hour");
const monthDay = z.string().regex(/^\d{2}-\d{2}$/, "MM-DD");
const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "kebab-case id");
const url = z.url({ protocol: /^https?$/ });
const usdRange = z
  .tuple([z.number().min(0), z.number().min(0)])
  .refine(([lo, hi]) => hi >= lo, "range must be [low, high]");
const weekday = z.number().int().min(0).max(6);
const month = z.number().int().min(1).max(12);
// California, roughly. The tighter check is each area's own box (`box` in its area.json,
// tested by `npm run validate`): a point outside that is a geocoding mistake.
const lat = z.number().min(32.3).max(42.1);
const lng = z.number().min(-124.6).max(-114.0);

export const VibeSchema = z.enum(VIBES);
export const SettingSchema = z.enum(SETTINGS);

export const KindSchema = z.object({
  id,
  name: text,
  group: z.enum(GROUPS),
  vibes: z.array(VibeSchema).min(1),
  setting: SettingSchema,
  timesOfDay: z.array(z.enum(TIMES_OF_DAY)).min(1),
  typicalMinutes: z.number().int().positive(),
  typicalCostForTwo: usdRange,
  /** template = no instance needed (home dates) */
  source: z.enum(["spots", "events", "template"]),
  blurb: text,
  /** Food or snacks the kind implies on top of the activity itself (a picnic needs a picnic). */
  extraFoodForTwo: usdRange.optional(),
  /** Template kinds only: one is drawn so the idea is concrete ("Cook a new cuisine: Ethiopian"). */
  ideas: z.array(text).optional(),
  /** Only offered in these areas (a ride on one city's rail line). Missing means everywhere. */
  areas: z.array(id).optional(),
});

const CostForTwoSchema = z.union([usdRange, z.literal("free"), z.null()]);

/** A clock time, or the sun: "17:30", "24:00" (a midnight close), "sunset", "sunset+60". */
const hoursClock = z
  .string()
  .regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00|(sunrise|sunset)([+-]\d{1,3})?)$/, 'HH:MM, "24:00", or "sunrise" / "sunset" with an optional +minutes');

/**
 * Opening hours, from the official page only. A missing entry means "not
 * known", which the card says. Never fill one in from memory or a third party.
 */
export const HoursSchema = z.object({
  /** Sunday first. Each day lists [open, close] spans; an empty list is a closed day. A close at or before the open runs past midnight. */
  week: z.array(z.array(z.tuple([hoursClock, hoursClock]))).length(7),
  /** Dates it is closed anyway (holidays, a winter break), both ends included. */
  closed: z.array(z.object({ from: ymd, to: ymd }).refine((r) => r.to >= r.from, "a closure must run forward")).optional(),
  /** The last day these hours are known to hold (a seasonal row, an announced change). After it they count as not known. */
  until: ymd.nullish(),
  /** A caveat from the page, in our words. */
  note: text.nullish(),
  /** The page the hours were read from, when it is not `url`. */
  source: url.nullish(),
});

/**
 * What the public rating said the last time it was looked at (lib/quality.ts, `npm run ratings`).
 * Only the verdict and the day are kept: the rating itself belongs to the service it came from
 * and is never written into this repo.
 * pass = clears the area's bar. new = opened too recently to have enough reviews, and what it has is good.
 * below = under the bar. few = too few reviews to say. closed = the service says it has shut.
 * missing = the service does not know the place.
 */
export const QUALITY_VERDICTS = ["pass", "new", "below", "few", "closed", "missing"] as const;
export const QualitySchema = z.object({ checked: ymd, verdict: z.enum(QUALITY_VERDICTS) });

export const SpotSchema = z.object({
  id,
  kinds: z.array(id).min(1),
  name: text,
  city: text,
  neighborhood: text.nullish(),
  address: text.nullish(),
  /** Search string used once to find the place on OpenStreetMap (scripts/geocode.ts). */
  geocodeQuery: z.string().nullish(),
  /** Public place coordinates, from OSM or the official site. */
  lat,
  lng,
  /** null means we could not confirm it: the card says "check the listing". */
  costForTwo: CostForTwoSchema,
  setting: SettingSchema,
  vibes: z.array(VibeSchema).min(1),
  minutes: z.number().int().positive(),
  bestTime: z.enum(["sunrise", "morning", "sunset", "night"]).nullish(),
  seasons: z.array(z.enum(SEASONS)).nullish(),
  /** Weekdays it is closed (0 = Sunday), only when the official page says so. */
  closedDays: z.array(weekday).nullish(),
  hours: HoursSchema.nullish(),
  /** True when there are no walk-in hours at all (by reservation, by class, by event), so no hours caution is shown. */
  noFixedHours: z.boolean().nullish(),
  bookingNeeded: z.boolean().nullish(),
  bartFriendly: z.boolean().nullish(),
  cuisine: text.nullish(),
  cuisineFamily: z.enum(CUISINE_FAMILIES).nullish(),
  /** New restaurants: when it opened (YYYY-MM-DD or YYYY-MM), for the freshness boost. */
  opened: z
    .string()
    .regex(/^\d{4}-\d{2}(-\d{2})?$/)
    .nullish(),
  /**
   * A hike's route, from the park's own page or trail map: which trail, how far, how much climbing.
   * Any part the official source does not state is left out, never estimated.
   */
  trail: z
    .object({
      /** the route by the names on the park's map: "Brushy Peak Loop", "Canyon View Trail to Little Yosemite" */
      route: text,
      /** the whole outing, there and back */
      miles: z.number().positive().nullish(),
      climbFt: z.number().int().positive().nullish(),
      shape: z.enum(["loop", "out-and-back", "one-way"]).nullish(),
      /** the official page or trail map the route and numbers come from, when it is not `url` (so a checker can find them) */
      source: url.nullish(),
    })
    .nullish(),
  /** What is seen from a viewpoint or a summit, in our words, 12 words at most ("Mount Diablo and the whole valley floor"). */
  view: text.nullish(),
  /** The place's id at Google Maps, which may be kept; found once by `npm run ratings`. */
  googlePlaceId: z.string().min(8).nullish(),
  /** A food place's last rating check. Missing means it has not been looked at yet. */
  quality: QualitySchema.nullish(),
  /** Our words, 15 words at most. */
  tips: text.nullish(),
  /** Official page that was actually opened. */
  url,
  /** Where we learned about it. */
  sourceUrl: url,
  lastVerified: ymd,
  status: z.enum(["active", "closed", "seasonal-closed"]),
});

export const CostSchema = z.object({
  free: z.boolean(),
  minPerPerson: z.number().min(0).nullish(),
  maxPerPerson: z.number().min(0).nullish(),
  note: text.nullish(),
});

/** Hand-made rules may not know the price: null is shown as "check the listing". */
export const RuleCostSchema = CostSchema.extend({ free: z.boolean().nullable() });

export const EventSchema = z.object({
  id: z.string().min(1),
  kind: id,
  title: text,
  /** ISO with offset, America/Los_Angeles */
  occurrences: z.array(z.object({ start: z.string().min(10), end: z.string().nullish() })).min(1),
  venue: text.nullish(),
  /** street address and town, as the event's own page gives it ("4444 Telegraph Ave, Oakland") */
  address: text.nullish(),
  city: text.nullish(),
  neighborhood: text.nullish(),
  /** id in data/places.json, or "unknown" (location shown as approximate) */
  zone: z.string().min(1),
  /** the venue's map point: published by the event's own page, or the catalog's own point for a venue it already has. Never geocoded on a schedule. */
  lat: lat.nullish(),
  lng: lng.nullish(),
  cost: CostSchema,
  rsvpRequired: z.boolean(),
  setting: SettingSchema,
  vibes: z.array(VibeSchema),
  minutes: z.number().int().positive().nullish(),
  /** 6 to 10, from triage */
  dateScore: z.number().min(6).max(10),
  summary: text,
  url,
  source: z.string().min(1),
  /** The source marked the listing "Sponsored" (a paid placement). The details sheet says so. */
  sponsored: z.boolean().nullish(),
  /** YYYY-MM-DD, for "just added" */
  firstSeen: ymd,
});

export const EventsFileSchema = z.object({
  generatedAt: z.string().nullable(),
  events: z.array(EventSchema),
});

const PatternSchema = z.discriminatedUnion("type", [
  // "first Friday": nth is 1..4, or -1 for the last one of the month
  z.object({
    type: z.literal("nth-weekday"),
    nth: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(-1)]),
    weekday,
  }),
  z.object({ type: z.literal("weekly"), weekday }),
]);

const ruleBase = {
  id,
  kind: id,
  name: text,
  venue: text.nullish(),
  address: text.nullish(),
  city: text,
  neighborhood: text.nullish(),
  geocodeQuery: z.string().nullish(),
  lat,
  lng,
  cost: RuleCostSchema,
  rsvpRequired: z.boolean(),
  setting: SettingSchema,
  vibes: z.array(VibeSchema).min(1),
  minutes: z.number().int().positive(),
  /** Canceled or closed dates. */
  exceptions: z.array(ymd),
  lastConfirmed: ymd,
  /** Lowercase words that match this event's title in a listings feed. */
  confirmPattern: z.string().min(3),
  summary: text,
  note: text.nullish(),
  url,
  sourceUrl: url,
  status: z.enum(["active", "paused"]),
};

export const RecurringSchema = z.object({
  ...ruleBase,
  pattern: PatternSchema,
  startTime: hhmm.nullable(),
  endTime: hhmm.nullable(),
  /** Months (1..12) it does not run. */
  monthsOff: z.array(month),
  /** "MM-DD" bounds when it only runs part of the year. */
  seasonStart: monthDay.nullish(),
  seasonEnd: monthDay.nullish(),
  /** Dates a matching listing confirmed (written by the daily pipeline). */
  confirmedDates: z.array(ymd).optional(),
});

export const AnnualSchema = z.object({
  ...ruleBase,
  usualMonths: z.array(month).min(1),
  usualTiming: text,
  /** The confirmed current or next edition. null = not announced, so it is never offered. */
  nextDates: z.object({ start: ymd, end: ymd.nullish() }).nullable(),
  dailyStart: hhmm.nullish(),
  dailyEnd: hhmm.nullish(),
  /** Weekdays it runs when it is not daily. */
  daysOfWeek: z.array(weekday).nullish(),
  confirmedDates: z.array(ymd).optional(),
});

/** The sides of San Francisco Bay (lib/picker/geo.ts). Any point that is not across that water counts as "eastbay", wherever it is. */
export const REGIONS = ["eastbay", "sf", "marin", "peninsula"] as const;

/** Zone centroid: neighborhood-level precision is enough for distance bands. */
export const PlaceSchema = z.object({
  id,
  name: text,
  /** Lowercase strings that mean this place in a listing ("downtown berkeley", "(berkeley)"). */
  aliases: z.array(z.string().min(2)),
  /** Too big to say what is "nearby" (a whole city): an event placed only this roughly is offered no second stop. */
  wide: z.boolean().optional(),
  /** Search string used once to find it on OpenStreetMap (scripts/geocode.ts). */
  geocodeQuery: z.string().nullish(),
  lat,
  lng,
});

export const VenueSchema = z.object({
  id,
  name: text,
  aliases: z.array(z.string().min(2)),
  zone: id,
  geocodeQuery: z.string().nullish(),
  lat: lat.nullish(),
  lng: lng.nullish(),
});

/**
 * The bar a food place has to clear (lib/quality.ts). An area states only what it changes:
 * a small town has fewer reviewers, so it may ask for fewer reviews, never for a lower rating
 * without Blake saying so.
 */
export const FoodBarSchema = z.object({
  /** the public rating a place needs to get in */
  minRating: z.number().min(3).max(5),
  /** a place already in stays until it falls under this, so one bad month does not drop it */
  keepRating: z.number().min(3).max(5),
  /** fewer reviews than this and the average means little */
  minReviews: z.number().int().min(1),
  /** the same, for a place that opened in the last `newDays` */
  minReviewsNew: z.number().int().min(1),
  newDays: z.number().int().min(1),
});
export type FoodBar = z.infer<typeof FoodBarSchema>;

/** Local geography the code knows by name. "bay": the bridges, their toll and San Francisco parking (lib/picker/geo.ts). */
export const AREA_RULES = ["bay"] as const;
/** Paths the site already uses, so no area can be called one of them. */
export const RESERVED_AREA_IDS = ["about", "api", "icons", "catalog", "a", "area", "areas", "settings"] as const;

/**
 * One area the app covers: a town and what is in reach of it. Everything about a place that
 * used to be written into the code lives here, in `data/areas/<id>/area.json`, beside that
 * area's own places, rules, events, zones, venues and feeds. How to open one: docs/new-area.md.
 */
export const AreaSchema = z.object({
  id: id.refine((v) => !(RESERVED_AREA_IDS as readonly string[]).includes(v), "that word is a page of the site"),
  /** As Settings and the chooser say it: "East Bay". */
  name: text,
  /** One line under the name: the towns it takes in. */
  covers: text,
  /** What to call the whole region when a listing names no town ("Bay Area"). */
  wideName: text,
  /** The two names as they are said inside a sentence, when that differs: "the East Bay", "the Bay Area". A town's name ("Chico") needs neither. */
  nameSaid: text.optional(),
  wideSaid: text.optional(),
  /** open: offered in the app. draft: being built, reachable by its own link and never offered. */
  status: z.enum(["open", "draft"]),
  /** The area served at the site's front door. Exactly one. */
  default: z.boolean().optional(),
  /** Pacific time only, until the clock code (lib/picker/time.ts) is taught another zone. */
  timeZone: z.literal("America/Los_Angeles"),
  /** A public square that stands in for home until one is set. Never anyone's home. */
  start: z.object({ label: text, lat, lng }),
  /** Every place in the area lies inside this box, and a typed home address is looked for inside it. */
  box: z
    .object({ south: lat, west: lng, north: lat, east: lng })
    .refine((b) => b.north > b.south && b.east > b.west, "a box runs south to north and west to east"),
  /** Areas near enough that their places are offered here too, as longer drives. */
  neighbors: z.array(id),
  rules: z.enum(AREA_RULES).nullish(),
  /** The local rail, named on a card when a place is easy by it ("BART"). */
  transit: text.nullish(),
  /**
   * How fast a straight-line km goes by car here, for the "about 20 min drive" on a card:
   * minutes = km x minutesPerKm + plusMinutes. Left out, it is a city's pace (1.6 and 5). A valley
   * joined by freeways is quicker per km. Fit it to a handful of drives a local would know.
   */
  drive: z.object({ minutesPerKm: z.number().min(0.5).max(3), plusMinutes: z.number().min(0).max(15) }).optional(),
  foodBar: FoodBarSchema.partial().optional(),
  /**
   * The area's own independent press, by web host ("pleasantonweekly.com"): the papers and magazines
   * whose picks count as an editorial signal here, beside the national guides (lib/audit.ts). A
   * visitor bureau, a downtown association or a city page is a directory of members, not a pick.
   */
  press: z.array(z.string().regex(/^[a-z0-9.-]+\.[a-z]{2,}$/, "a bare web host")).optional(),
});

/**
 * A place that was looked at for an area and left out, and why (`dropped.json` beside the area's
 * other files). The next research pass reads it, so nobody spends time on a closed place twice, and
 * the audit counts it: how many were weighed for every one kept says how hard the list was picked.
 */
export const DROP_REASONS = [
  "closed", // the place, or its own site, says it has shut
  "no-official-site", // only a social page, a booking platform or a directory
  "refused", // its site refused us (403, 429, a bot wall, robots.txt): never worked around
  "stale", // its site has not been updated in a year or more, or shows old dates
  "no-address", // its own site gives no street address
  "chain", // more than three places under one name
  "not-for-a-date", // children's, trade only, members only, a weak fit
  "duplicate", // already in the catalog under another name
  "unverifiable", // facts disagree with each other and no official page settles them
] as const;
export const DroppedSchema = z.object({
  name: text,
  city: text,
  reason: z.enum(DROP_REASONS),
  /** in our words, short */
  note: text.nullish(),
  url: url.nullish(),
  checked: ymd,
});
export type Dropped = z.infer<typeof DroppedSchema>;

/**
 * The last measured quality of an area (`quality.json`), written by the scripts that measure it:
 * `npm run links:check` (every official page opened), `npm run area:factcheck` (a random sample
 * checked fact by fact against the official pages by a second, independent pass) and
 * `npm run area:audit` (completeness, coverage and the gates). Kept so the state of each area is
 * visible in the repo, and so the audit can say how long ago each was measured.
 */
export const QualityFileSchema = z.object({
  links: z
    .object({ checked: ymd, opened: z.number().int(), ok: z.number().int(), refused: z.number().int(), dead: z.array(z.string()) })
    .optional(),
  factCheck: z
    .object({
      checked: ymd,
      entries: z.number().int(),
      claims: z.number().int(),
      confirmed: z.number().int(),
      wrong: z.number().int(),
      notStated: z.number().int(),
      /** entries with at least one wrong fact, or closed */
      wrongEntries: z.number().int(),
      /** places the second pass found closed */
      closed: z.array(z.string()),
      /** exact one-sided 95% upper bound on the share of entries that are wrong */
      errorUpper95: z.number().min(0).max(1),
    })
    .optional(),
  audit: z
    .object({ checked: ymd, gatesPassed: z.number().int(), gates: z.number().int(), findings: z.number().int() })
    .optional(),
});
export type QualityFile = z.infer<typeof QualityFileSchema>;

/** An event feed (pipeline/sources.ts explains each field). Kept beside its area in `sources.json`. */
export const SourceSchema = z.object({
  id,
  name: text,
  url,
  homepage: url,
  use: z.enum(["events", "openings"]),
  originality: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  enabled: z.boolean(),
  notes: z.string().optional(),
  format: z.enum(["rss", "ics"]).optional(),
  dates: z.enum(["title", "pubdate", "event", "fields", "page"]).optional(),
  place: z.object({ venue: z.string().optional(), city: z.string().optional(), zone: z.string().optional() }).optional(),
  keep: z.array(z.string()).optional(),
  drop: z.array(z.string()).optional(),
  maxItems: z.number().int().positive().optional(),
  lookaheadDays: z.number().int().positive().optional(),
  /**
   * Other areas this feed also serves. One fetch, and each of those areas reads the listings for
   * itself, keeping what is near it and placing it among its own zones (Funcheap covers the whole
   * bay: the East Bay lists it, and San Francisco is served by it too).
   */
  alsoFor: z.array(id).optional(),
});

export const HiddenSchema = z.object({ ids: z.array(z.string()), urls: z.array(z.string()) });

export type Vibe = z.infer<typeof VibeSchema>;
export type Setting = z.infer<typeof SettingSchema>;
export type Group = (typeof GROUPS)[number];
export type TimeOfDay = (typeof TIMES_OF_DAY)[number];
export type Season = (typeof SEASONS)[number];
export type Region = (typeof REGIONS)[number];
export type Kind = z.infer<typeof KindSchema>;
export type Spot = z.infer<typeof SpotSchema>;
export type EventCost = z.infer<typeof CostSchema>;
export type RuleCost = z.infer<typeof RuleCostSchema>;
export type DatedEvent = z.infer<typeof EventSchema>;
export type Recurring = z.infer<typeof RecurringSchema>;
export type Annual = z.infer<typeof AnnualSchema>;
export type Place = z.infer<typeof PlaceSchema>;
export type Venue = z.infer<typeof VenueSchema>;
export type Area = z.infer<typeof AreaSchema>;
export type Quality = z.infer<typeof QualitySchema>;


/** Everything the picker needs, shipped to the phone as one object. */
export interface Catalog {
  /** The area this catalog is for. */
  area: Area;
  /** Every area the app offers (the open ones), for the chooser in Settings. */
  areas: import("./area").AreaChoice[];
  kinds: Kind[];
  spots: Spot[];
  events: DatedEvent[];
  recurring: Recurring[];
  annual: Annual[];
  places: Place[];
  /**
   * Ids of the spots, rules and events that come from a neighbor area (`neighbors` in area.json).
   * They are offered as longer drives and weigh less in a draw, so a neighbor stays the exception.
   */
  away: string[];
  /** YYYY-MM-DD the site was built (Pacific), shown on the About page */
  builtOn: string;
}
