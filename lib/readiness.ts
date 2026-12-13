// Server side only: is an area full enough to hand to someone? An area is opened by
// setting "status": "open" in its area.json, and `npm run validate` refuses that until
// every line here is met, so nobody is ever sent a jar that is half empty.
// `npm run area:check` prints the same list with what is still missing.
import fs from "node:fs";
import { z } from "zod";
import { AREA_FILES, areaFile, inBox, readArea, spotFiles } from "./areas";
import { clearsBar, isFoodPlace } from "./quality";
import { EventsFileSchema, KindSchema, PlaceSchema, RecurringSchema, AnnualSchema, SourceSchema, SpotSchema, type Kind } from "./schema";
import path from "node:path";
import { DATA_DIR } from "./areas";

/** What an area needs before it is opened. Changing a number here changes it for every area. */
export const OPEN_BAR = {
  /** places in all, so a month of weekly dates never repeats */
  places: 40,
  /** different kinds of date among them, so the jar does not feel like one list */
  kinds: 15,
  /** places to eat or drink that clear the rating bar */
  food: 10,
  /** places outdoors */
  outdoors: 8,
  /** something on a calendar: repeating and seasonal rules together */
  rules: 6,
  /** event feeds that are switched on */
  feeds: 3,
  /** zones, so a feed event can be placed in a neighborhood */
  zones: 8,
} as const;

/**
 * What a full area looks like, past the floors (Blake, 2026-12-13: at least 100 places to eat and
 * drink where the town has them, and hikes and views researched in depth). Not blockers: a small
 * town may not have 100 good places, and saying so is better than padding the list.
 */
export const AIM = {
  food: 100,
  /** hikes, each a named route from a named trailhead */
  hikes: 18,
  /** sunset and sunrise spots, each saying what is seen */
  views: 8,
} as const;

export interface Readiness {
  id: string;
  status: "open" | "draft";
  counts: { places: number; kinds: number; food: number; foodUnchecked: number; outdoors: number; hikes: number; hikesWithRoute: number; views: number; rules: number; feeds: number; zones: number; events: number };
  /** what is still short, in words; empty when the area can be opened */
  missing: string[];
  /** kinds of date with no place here yet (not a blocker: no town has every kind) */
  emptyKinds: string[];
}

const load = <T extends z.ZodType>(file: string, schema: T, fallback: z.infer<T>): z.infer<T> => {
  if (!fs.existsSync(file)) return fallback;
  const parsed = schema.safeParse(JSON.parse(fs.readFileSync(file, "utf8")));
  return parsed.success ? parsed.data : fallback;
};

export function readiness(id: string): Readiness {
  const area = readArea(id);
  const kinds: Kind[] = load(path.join(DATA_DIR, "kinds.json"), z.array(KindSchema), []).filter((k) => !k.areas || k.areas.includes(id));
  const group = (kindId: string) => kinds.find((k) => k.id === kindId)?.group;
  const spots = spotFiles(id)
    .flatMap((f) => load(f, z.array(SpotSchema), []))
    .filter((s) => s.status === "active");
  const food = spots.filter((s) => isFoodPlace(s, kinds));
  const rules =
    load(areaFile(id, AREA_FILES.recurring), z.array(RecurringSchema), []).filter((r) => r.status === "active").length +
    load(areaFile(id, AREA_FILES.annual), z.array(AnnualSchema), []).filter((r) => r.status === "active").length;
  const counts = {
    places: spots.length,
    kinds: new Set(spots.flatMap((s) => s.kinds)).size,
    food: food.filter(clearsBar).length,
    foodUnchecked: food.filter((s) => !s.quality).length,
    outdoors: spots.filter((s) => s.kinds.some((k) => group(k) === "outdoors")).length,
    hikes: spots.filter((s) => s.kinds.some((k) => k === "hike-short" || k === "hike-big")).length,
    hikesWithRoute: spots.filter((s) => s.kinds.some((k) => k === "hike-short" || k === "hike-big") && s.trail).length,
    views: spots.filter((s) => s.kinds.some((k) => k === "sunset-spot" || k === "sunrise-spot")).length,
    rules,
    feeds: load(areaFile(id, AREA_FILES.sources), z.array(SourceSchema), []).filter((s) => s.enabled && s.use === "events").length,
    zones: load(areaFile(id, AREA_FILES.places), z.array(PlaceSchema), []).length,
    events: load(areaFile(id, AREA_FILES.events), EventsFileSchema, { generatedAt: null, events: [] }).events.length,
  };
  const missing: string[] = [];
  const need = (have: number, want: number, what: string) => {
    if (have < want) missing.push(`${what}: ${have} of ${want}`);
  };
  need(counts.places, OPEN_BAR.places, "places");
  need(counts.kinds, OPEN_BAR.kinds, "kinds of date with a place");
  need(counts.food, OPEN_BAR.food, "places to eat or drink that clear the rating bar");
  need(counts.outdoors, OPEN_BAR.outdoors, "places outdoors");
  need(counts.rules, OPEN_BAR.rules, "repeating or seasonal events");
  need(counts.feeds, OPEN_BAR.feeds, "event feeds switched on");
  need(counts.zones, OPEN_BAR.zones, "zones");
  if (!inBox(area, area.start)) missing.push("the start point is outside the area's box");
  const emptyKinds = kinds.filter((k) => k.source === "spots" && !spots.some((s) => s.kinds.includes(k.id))).map((k) => k.id);
  return { id, status: area.status, counts, missing, emptyKinds };
}
