// Server side only: reads one area's catalog from data/ at build time, checks it
// against the schemas, and hands the picker one object. A bad data file fails
// the build instead of reaching a phone.
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { AREA_FILES, DATA_DIR, areaFile, defaultArea, listAreas, readArea, shown, spotFiles } from "./areas";
import { areaHref } from "./area";
import { clearsBar, isFoodPlace } from "./quality";
import {
  AnnualSchema,
  EventsFileSchema,
  HiddenSchema,
  KindSchema,
  PlaceSchema,
  RecurringSchema,
  SpotSchema,
  type Catalog,
  type Spot,
} from "./schema";

function read<T extends z.ZodType>(
  full: string,
  schema: T,
  fallback?: z.infer<T>,
  prepare: (json: unknown) => unknown = (j) => j,
): z.infer<T> {
  if (!fs.existsSync(full)) {
    if (fallback !== undefined) return fallback;
    throw new Error(`missing data file: ${shown(full)}`);
  }
  const parsed = schema.safeParse(prepare(JSON.parse(fs.readFileSync(full, "utf8"))));
  if (!parsed.success) {
    throw new Error(`${shown(full)} does not match its schema:\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}

function pacificToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/**
 * The catalog for one area: its own folder, plus the folders of the areas it names as
 * neighbors (their places are simply longer drives). With no id, the area at the front door.
 */
export function loadCatalog(areaId?: string): Catalog {
  const area = areaId ? readArea(areaId) : defaultArea();
  const from = [area.id, ...area.neighbors.filter((n) => n !== area.id)];
  const hidden = read(path.join(DATA_DIR, "hidden.json"), HiddenSchema, { ids: [], urls: [] });
  const gone = (id: string, url?: string | null) => hidden.ids.includes(id) || (url ? hidden.urls.includes(url) : false);
  // A kind tied to one town's own thing (its rail line) is only offered there.
  const kinds = read(path.join(DATA_DIR, "kinds.json"), z.array(KindSchema)).filter((k) => !k.areas || k.areas.includes(area.id));

  const spots: Spot[] = [];
  const seen = new Set<string>();
  for (const file of from.flatMap(spotFiles)) {
    // A spot that has not been through `npm run geocode` yet is left out rather than
    // breaking the build (`npm run validate` in CI still insists on coordinates).
    const located = (json: unknown) =>
      Array.isArray(json) ? json.filter((s) => typeof s?.lat === "number" && typeof s?.lng === "number") : json;
    for (const spot of read(file, z.array(SpotSchema), undefined, located)) {
      // Closed places and anything in hidden.json never reach the phone.
      if (spot.status === "closed" || gone(spot.id, spot.url) || seen.has(spot.id)) continue;
      // Nor does a food place whose last rating check put it under the bar (lib/quality.ts).
      if (isFoodPlace(spot, kinds) && !clearsBar(spot)) continue;
      seen.add(spot.id);
      spots.push(spot);
    }
  }

  const each = <T,>(file: string, load: (full: string) => T[]): T[] => from.flatMap((id) => load(areaFile(id, file)));
  return {
    area,
    areas: listAreas()
      .filter((a) => a.status === "open" || a.id === area.id)
      .map((a) => ({ id: a.id, name: a.name, covers: a.covers, href: areaHref(a) })),
    kinds,
    spots,
    events: each(AREA_FILES.events, (f) => read(f, EventsFileSchema, { generatedAt: null, events: [] }).events).filter((e) => !gone(e.id, e.url)),
    recurring: each(AREA_FILES.recurring, (f) => read(f, z.array(RecurringSchema), [])).filter((r) => r.status === "active" && !gone(r.id, r.url)),
    annual: each(AREA_FILES.annual, (f) => read(f, z.array(AnnualSchema), [])).filter((r) => r.status === "active" && r.nextDates && !gone(r.id, r.url)),
    places: each(AREA_FILES.places, (f) => read(f, z.array(PlaceSchema), [])),
    builtOn: pacificToday(),
  };
}
