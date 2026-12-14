// Server side only: the areas the app covers, read from data/areas/. One folder
// is one area: its area.json (lib/schema.ts, AreaSchema) and, beside it, that
// area's own places, rules, events, zones, venues and feeds. Nothing about a
// particular town lives in the code, so opening a new one is adding a folder
// (docs/new-area.md).
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { inBox } from "./area";
import { AreaSchema, SourceSchema, type Area } from "./schema";

export { inBox };

export const DATA_DIR = path.join(process.cwd(), "data");
export const AREAS_DIR = path.join(DATA_DIR, "areas");

/** The files every area has, named once. */
export const AREA_FILES = {
  area: "area.json",
  sources: "sources.json",
  recurring: "recurring.json",
  annual: "annual.json",
  events: "events.json",
  places: "places.json",
  venues: "venues.json",
  spots: "spots",
  dropped: "dropped.json",
  quality: "quality.json",
} as const;

export function areaDir(id: string): string {
  return path.join(AREAS_DIR, id);
}

/** A file inside an area's folder. */
export function areaFile(id: string, file: string): string {
  return path.join(areaDir(id), file);
}

export function areaIds(): string[] {
  if (!fs.existsSync(AREAS_DIR)) return [];
  return fs
    .readdirSync(AREAS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(AREAS_DIR, d.name, AREA_FILES.area)))
    .map((d) => d.name)
    .sort();
}

export function readArea(id: string): Area {
  const file = areaFile(id, AREA_FILES.area);
  if (!fs.existsSync(file)) throw new Error(`no such area: data/areas/${id}/area.json is missing`);
  const parsed = AreaSchema.safeParse(JSON.parse(fs.readFileSync(file, "utf8")));
  if (!parsed.success) throw new Error(`data/areas/${id}/area.json does not match its schema:\n${z.prettifyError(parsed.error)}`);
  if (parsed.data.id !== id) throw new Error(`data/areas/${id}/area.json says its id is "${parsed.data.id}": the folder and the id must match`);
  return parsed.data;
}

export function listAreas(): Area[] {
  return areaIds().map(readArea);
}

/** The area at the site's front door. */
export function defaultArea(): Area {
  const areas = listAreas();
  const found = areas.find((a) => a.default);
  if (!found) throw new Error("no area is marked default: one area.json needs \"default\": true");
  return found;
}

/** One area's event feeds, as its sources.json lists them. An area with no file yet has none. */
export function readSources(id: string): z.infer<typeof SourceSchema>[] {
  const file = areaFile(id, AREA_FILES.sources);
  if (!fs.existsSync(file)) return [];
  const parsed = z.array(SourceSchema).safeParse(JSON.parse(fs.readFileSync(file, "utf8")));
  if (!parsed.success) throw new Error(`${shown(file)} does not match its schema:\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

/** The feeds an area's events come from: its own, then any other area's that also serves it (`alsoFor`). */
export function feedsFor(id: string): z.infer<typeof SourceSchema>[] {
  const others = areaIds()
    .filter((a) => a !== id)
    .flatMap((a) => readSources(a).filter((s) => s.alsoFor?.includes(id)));
  return [...readSources(id), ...others];
}

/** The spot files of one area, as full paths, in a fixed order. */
export function spotFiles(id: string): string[] {
  const dir = areaFile(id, AREA_FILES.spots);
  return fs.existsSync(dir)
    ? fs
        .readdirSync(dir)
        .filter((f) => f.endsWith(".json"))
        .sort()
        .map((f) => path.join(dir, f))
    : [];
}

/** A path as a person reads it in a message: "data/areas/eastbay/spots/food.json". */
export function shown(file: string): string {
  return path.relative(process.cwd(), file).replace(/\\/g, "/");
}
