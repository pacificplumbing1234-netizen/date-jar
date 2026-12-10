// Server side only: reads the catalog from data/ at build time, checks it
// against the schemas, and hands the picker one object. A bad data file fails
// the build instead of reaching a phone.
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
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

const DATA = path.join(process.cwd(), "data");

function read<T extends z.ZodType>(
  file: string,
  schema: T,
  fallback?: z.infer<T>,
  prepare: (json: unknown) => unknown = (j) => j,
): z.infer<T> {
  const full = path.join(DATA, file);
  if (!fs.existsSync(full)) {
    if (fallback !== undefined) return fallback;
    throw new Error(`missing data file: data/${file}`);
  }
  const parsed = schema.safeParse(prepare(JSON.parse(fs.readFileSync(full, "utf8"))));
  if (!parsed.success) {
    throw new Error(`data/${file} does not match its schema:\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}

export function spotFiles(): string[] {
  const dir = path.join(DATA, "spots");
  return fs.existsSync(dir)
    ? fs
        .readdirSync(dir)
        .filter((f) => f.endsWith(".json"))
        .sort()
        .map((f) => `spots/${f}`)
    : [];
}

function pacificToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function loadCatalog(): Catalog {
  const hidden = read("hidden.json", HiddenSchema, { ids: [], urls: [] });
  const gone = (id: string, url?: string | null) => hidden.ids.includes(id) || (url ? hidden.urls.includes(url) : false);

  const spots: Spot[] = [];
  const seen = new Set<string>();
  for (const file of spotFiles()) {
    // A spot that has not been through `npm run geocode` yet is left out rather than
    // breaking the build (`npm run validate` in CI still insists on coordinates).
    const located = (json: unknown) =>
      Array.isArray(json) ? json.filter((s) => typeof s?.lat === "number" && typeof s?.lng === "number") : json;
    for (const spot of read(file, z.array(SpotSchema), undefined, located)) {
      // Closed places and anything in hidden.json never reach the phone.
      if (spot.status === "closed" || gone(spot.id, spot.url) || seen.has(spot.id)) continue;
      seen.add(spot.id);
      spots.push(spot);
    }
  }

  return {
    kinds: read("kinds.json", z.array(KindSchema)),
    spots,
    events: read("events.json", EventsFileSchema, { generatedAt: null, events: [] }).events.filter((e) => !gone(e.id, e.url)),
    recurring: read("recurring.json", z.array(RecurringSchema), []).filter((r) => r.status === "active" && !gone(r.id, r.url)),
    annual: read("annual.json", z.array(AnnualSchema), []).filter((r) => r.status === "active" && r.nextDates && !gone(r.id, r.url)),
    places: read("places.json", z.array(PlaceSchema), []),
    builtOn: pacificToday(),
  };
}
