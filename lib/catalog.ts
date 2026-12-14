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
  type DatedEvent,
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

/** The day an occurrence starts on, Pacific. */
function pacificDay(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

/** One event as two feeds would both describe it: its title in plain letters and the day it starts. */
export function eventKey(e: Pick<DatedEvent, "title" | "occurrences">): string {
  const title = e.title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim();
  return `${title}|${e.occurrences[0] ? pacificDay(e.occurrences[0].start) : ""}`;
}

/**
 * The catalog for one area: its own folder, plus the folders of the open areas it names as
 * neighbors (their places are simply longer drives, and weigh less in a draw: `away`). With no
 * id, the area at the front door. A draft neighbor is left out until it is opened.
 */
export function loadCatalog(areaId?: string): Catalog {
  const area = areaId ? readArea(areaId) : defaultArea();
  const neighbors = area.neighbors.filter((n) => n !== area.id && readArea(n).status === "open");
  const from = [area.id, ...neighbors];
  const hidden = read(path.join(DATA_DIR, "hidden.json"), HiddenSchema, { ids: [], urls: [] });
  const gone = (id: string, url?: string | null) => hidden.ids.includes(id) || (url ? hidden.urls.includes(url) : false);
  // A kind tied to one town's own thing (its rail line) is only offered there.
  const kinds = read(path.join(DATA_DIR, "kinds.json"), z.array(KindSchema)).filter((k) => !k.areas || k.areas.includes(area.id));

  const spots: Spot[] = [];
  const seen = new Set<string>();
  const away = new Set<string>();
  for (const [file, home] of from.flatMap((id) => spotFiles(id).map((f) => [f, id === area.id] as const))) {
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
      if (!home) away.add(spot.id);
    }
  }

  // Each file of every area in `from`, own area first; what a neighbor brings is marked away.
  const each = <T extends { id: string }>(file: string, load: (full: string) => T[]): T[] =>
    from.flatMap((id) =>
      load(areaFile(id, file)).map((x) => {
        if (id !== area.id) away.add(x.id);
        return x;
      }),
    );

  // Two areas' feeds can list the same show (Funcheap and the venue's own calendar): the first,
  // this area's own, is kept.
  const listed = new Set<string>();
  const events = each(AREA_FILES.events, (f) => read(f, EventsFileSchema, { generatedAt: null, events: [] }).events).filter((e) => {
    if (gone(e.id, e.url)) return false;
    const key = eventKey(e);
    if (listed.has(key)) return false;
    listed.add(key);
    return true;
  });

  // Zones: this area's and its neighbors', and any other zone an event names (a neighbor's feed
  // can place a listing in a third area), so no event loses its place on the way to the phone.
  // A zone not yet through `npm run geocode` is left out, as a spot is (validate still insists).
  const located = (json: unknown) => (Array.isArray(json) ? json.filter((p) => typeof p?.lat === "number" && typeof p?.lng === "number") : json);
  const places = from.flatMap((id) => read(areaFile(id, AREA_FILES.places), z.array(PlaceSchema), [], located));
  const known = new Set(places.map((p) => p.id));
  const missing = new Set(events.map((e) => e.zone).filter((z) => z !== "unknown" && !known.has(z)));
  if (missing.size > 0) {
    for (const other of listAreas()) {
      if (from.includes(other.id)) continue;
      for (const p of read(areaFile(other.id, AREA_FILES.places), z.array(PlaceSchema), [], located)) if (missing.has(p.id)) places.push(p);
    }
  }

  const recurring = each(AREA_FILES.recurring, (f) => read(f, z.array(RecurringSchema), [])).filter((r) => r.status === "active" && !gone(r.id, r.url));
  const annual = each(AREA_FILES.annual, (f) => read(f, z.array(AnnualSchema), [])).filter((r) => r.status === "active" && r.nextDates && !gone(r.id, r.url));
  const offered = new Set([...spots.map((s) => s.id), ...events.map((e) => e.id), ...recurring.map((r) => r.id), ...annual.map((r) => r.id)]);
  return {
    area,
    areas: listAreas()
      .filter((a) => a.status === "open" || a.id === area.id)
      .map((a) => ({ id: a.id, name: a.name, covers: a.covers, href: areaHref(a) })),
    kinds,
    spots,
    events,
    recurring,
    annual,
    places,
    away: [...away].filter((id) => offered.has(id)),
    builtOn: pacificToday(),
  };
}
