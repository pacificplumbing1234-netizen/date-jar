/**
 * npm run data:check -- data/areas/livermore/spots/food.json
 *
 * Checks one data file on its own, while an area is being filled: the same rules as
 * `npm run validate` for that file (its schema, the house rules, the area's box), without
 * tripping over other files that are still half written. The area is read from the path.
 * Works on a spots file, recurring.json, annual.json, places.json, venues.json and sources.json.
 */
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { DATA_DIR, inBox, readArea } from "../lib/areas";
import { AnnualSchema, KindSchema, PlaceSchema, RecurringSchema, SourceSchema, SpotSchema, VenueSchema } from "../lib/schema";

const file = process.argv[2];
if (!file || !fs.existsSync(file)) {
  console.error("say which file: npm run data:check -- data/areas/<area>/spots/<name>.json");
  process.exit(1);
}
const rel = path.relative(DATA_DIR, path.resolve(file)).replace(/\\/g, "/");
const m = /^areas\/([^/]+)\/(.+)$/.exec(rel);
if (!m) {
  console.error("the file has to be inside data/areas/<area>/");
  process.exit(1);
}
const area = readArea(m[1]);
const name = m[2];
const raw = fs.readFileSync(file, "utf8");
const problems: string[] = [];
const dash = raw.match(/[\u2012-\u2015]/);
if (dash) problems.push(`an em or en dash near "${raw.slice(Math.max(0, dash.index! - 30), dash.index! + 10).replace(/\s+/g, " ")}"`);

const kinds = new Map(z.array(KindSchema).parse(JSON.parse(fs.readFileSync(path.join(DATA_DIR, "kinds.json"), "utf8"))).map((k) => [k.id, k]));
const schema = name.startsWith("spots/")
  ? z.array(SpotSchema.extend({ lat: SpotSchema.shape.lat.optional(), lng: SpotSchema.shape.lng.optional() }))
  : name === "recurring.json"
    ? z.array(RecurringSchema.extend({ lat: RecurringSchema.shape.lat.optional(), lng: RecurringSchema.shape.lng.optional() }))
    : name === "annual.json"
      ? z.array(AnnualSchema.extend({ lat: AnnualSchema.shape.lat.optional(), lng: AnnualSchema.shape.lng.optional() }))
      : name === "places.json"
        ? z.array(PlaceSchema.extend({ lat: PlaceSchema.shape.lat.optional(), lng: PlaceSchema.shape.lng.optional() }))
        : name === "venues.json"
          ? z.array(VenueSchema.extend({ zone: VenueSchema.shape.zone.optional() }))
          : name === "sources.json"
            ? z.array(SourceSchema)
            : null;
if (!schema) {
  console.error(`no check for ${name}`);
  process.exit(1);
}
let rows: Record<string, unknown>[] = [];
try {
  const parsed = schema.safeParse(JSON.parse(raw));
  if (!parsed.success) problems.push(z.prettifyError(parsed.error));
  else rows = parsed.data as Record<string, unknown>[];
} catch (err) {
  problems.push(`not valid JSON (${(err as Error).message})`);
}

const ids = new Set<string>();
let unplaced = 0;
for (const r of rows) {
  const id = String(r.id);
  if (ids.has(id)) problems.push(`"${id}" is used twice`);
  ids.add(id);
  for (const k of (r.kinds as string[] | undefined) ?? (r.kind ? [r.kind as string] : [])) if (!kinds.has(k)) problems.push(`${id}: unknown kind "${k}"`);
  if (typeof r.tips === "string" && r.tips.trim().split(/\s+/).length > 15) problems.push(`${id}: tips are over 15 words`);
  if (typeof r.view === "string" && r.view.trim().split(/\s+/).length > 12) problems.push(`${id}: view is over 12 words`);
  if (typeof r.summary === "string" && name !== "sources.json" && r.summary.trim().split(/\s+/).length > 20) problems.push(`${id}: summary is over 20 words`);
  if (typeof r.lat === "number" && typeof r.lng === "number") {
    if (!inBox(area, { lat: r.lat, lng: r.lng })) problems.push(`${id}: ${r.lat}, ${r.lng} is outside the ${area.id} box`);
  } else if (name !== "sources.json") unplaced++;
  // A place with no way to be found on the map cannot be offered.
  if (name.startsWith("spots/") && typeof r.lat !== "number" && !r.geocodeQuery && !r.address) problems.push(`${id}: needs an address or a geocodeQuery`);
}

if (problems.length) {
  console.error(`${problems.length} problem(s) in ${rel}:\n` + problems.map((p) => " - " + p).join("\n"));
  process.exit(1);
}
console.log(`ok: ${rows.length} row(s) in ${rel}${unplaced ? `, ${unplaced} still to be given a map point by npm run geocode` : ""}`);
