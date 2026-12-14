/**
 * npm run validate
 * Checks every data file against the schemas in lib/schema.ts, plus the rules a
 * schema cannot express, area by area. Runs in CI on every push; exits 1 on any problem.
 */
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { AREA_FILES, DATA_DIR, areaFile, areaIds, inBox, shown, spotFiles } from "../lib/areas";
import { QUALITY_STALE_DAYS, isFoodPlace } from "../lib/quality";
import { readiness } from "../lib/readiness";
import {
  AnnualSchema,
  AreaSchema,
  DroppedSchema,
  QualityFileSchema,
  EventsFileSchema,
  HiddenSchema,
  KindSchema,
  PlaceSchema,
  RecurringSchema,
  SourceSchema,
  SpotSchema,
  VenueSchema,
  type Area,
} from "../lib/schema";

const problems: string[] = [];
const notes: string[] = [];

function load<T extends z.ZodType>(full: string, schema: T, optional = false): z.infer<T> | null {
  const file = shown(full);
  if (!fs.existsSync(full)) {
    if (!optional) problems.push(`${file}: missing`);
    return null;
  }
  const raw = fs.readFileSync(full, "utf8");
  // House rule: no em or en dashes anywhere a person might read them.
  const dash = raw.match(/[‒-―]/);
  if (dash) problems.push(`${file}: contains an em or en dash near "${raw.slice(Math.max(0, dash.index! - 30), dash.index! + 10).replace(/\s+/g, " ")}"`);
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (err) {
    problems.push(`${file}: not valid JSON (${(err as Error).message})`);
    return null;
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    problems.push(`${file}:\n${z.prettifyError(parsed.error)}`);
    return null;
  }
  return parsed.data;
}

/** Ids are shared by every area (a date on one phone names a place by id alone), so they are unique across all of them. */
const seenIds = new Map<string, Map<string, string>>();
function unique(label: string, where: string, ids: string[]) {
  const seen = seenIds.get(label) ?? new Map<string, string>();
  seenIds.set(label, seen);
  for (const id of ids) {
    if (seen.has(id)) problems.push(`${label}: "${id}" is used twice (${seen.get(id)} and ${where})`);
    seen.set(id, where);
  }
}

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const daysSince = (ymd: string) => Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${ymd}T12:00:00Z`)) / 86_400_000);

const ids = areaIds();
if (ids.length === 0) problems.push("data/areas: no area found");

const kinds = load(path.join(DATA_DIR, "kinds.json"), z.array(KindSchema)) ?? [];
const kindIds = new Set(kinds.map((k) => k.id));
unique("kinds", "kinds.json", kinds.map((k) => k.id));
for (const k of kinds) for (const a of k.areas ?? []) if (!ids.includes(a)) problems.push(`kinds.json: ${k.id} names an area that does not exist ("${a}")`);
load(path.join(DATA_DIR, "hidden.json"), HiddenSchema);

const areas: Area[] = [];
const summary: string[] = [];
// Every zone in the app: a feed that serves two areas, or a neighbor's, can place an event in
// another area's zone, and the catalog finds it there (lib/catalog.ts).
const everyZone = new Set(ids.flatMap((a) => (JSON.parse(fs.existsSync(areaFile(a, AREA_FILES.places)) ? fs.readFileSync(areaFile(a, AREA_FILES.places), "utf8") : "[]") as { id: string }[]).map((p) => p.id)));

for (const id of ids) {
  const area = load(areaFile(id, AREA_FILES.area), AreaSchema);
  if (!area) continue;
  areas.push(area);
  const at = `data/areas/${id}`;
  if (area.id !== id) problems.push(`${at}/area.json: its id is "${area.id}", the folder is "${id}"`);
  if (!inBox(area, area.start)) problems.push(`${at}/area.json: the start point is outside the area's own box`);
  for (const n of area.neighbors) if (!ids.includes(n)) problems.push(`${at}/area.json: neighbor "${n}" is not an area`);
  /** A point outside the area's box is a geocoding mistake, or a place filed under the wrong area. */
  const inside = (what: string, p: { lat?: number | null; lng?: number | null }) => {
    if (typeof p.lat === "number" && typeof p.lng === "number" && !inBox(area, { lat: p.lat, lng: p.lng })) {
      problems.push(`${at}: ${what} is at ${p.lat}, ${p.lng}, outside this area's box`);
    }
  };

  const spots = spotFiles(id).flatMap((f) => (load(f, z.array(SpotSchema)) ?? []).map((s) => ({ ...s, file: shown(f) })));
  unique("spots", at, spots.map((s) => s.id));
  let unchecked = 0;
  for (const s of spots) {
    for (const k of s.kinds) if (!kindIds.has(k)) problems.push(`${s.file}: ${s.id} uses unknown kind "${k}"`);
    if (s.tips && s.tips.trim().split(/\s+/).length > 15) problems.push(`${s.file}: ${s.id} tips are over 15 words`);
    inside(`spot ${s.id}`, s);
    if (s.status !== "active" || !isFoodPlace(s, kinds)) continue;
    if (!s.quality) unchecked++;
    else if (daysSince(s.quality.checked) > QUALITY_STALE_DAYS) notes.push(`${id}: the rating check on ${s.id} is ${daysSince(s.quality.checked)} days old`);
    else if (s.quality.verdict === "missing") notes.push(`${id}: the rating service could not find ${s.id}; a person should look`);
  }
  if (unchecked > 0) notes.push(`${id}: ${unchecked} food place(s) have not had a rating check yet (npm run ratings)`);

  const recurring = load(areaFile(id, AREA_FILES.recurring), z.array(RecurringSchema), true) ?? [];
  const annual = load(areaFile(id, AREA_FILES.annual), z.array(AnnualSchema), true) ?? [];
  unique("rules", at, [...recurring, ...annual].map((r) => r.id));
  for (const r of [...recurring, ...annual]) {
    if (!kindIds.has(r.kind)) problems.push(`${at}: rule ${r.id} uses unknown kind "${r.kind}"`);
    if (r.summary.trim().split(/\s+/).length > 20) problems.push(`${at}: rule ${r.id} summary is over 20 words`);
    inside(`rule ${r.id}`, r);
  }
  for (const r of annual) {
    if (r.nextDates?.end && r.nextDates.end < r.nextDates.start) problems.push(`${at}: annual ${r.id} ends before it starts`);
  }

  const places = load(areaFile(id, AREA_FILES.places), z.array(PlaceSchema), true) ?? [];
  unique("zones", at, places.map((p) => p.id));
  for (const p of places) inside(`zone ${p.id}`, p);
  const placeIds = new Set(places.map((p) => p.id));
  const venues = load(areaFile(id, AREA_FILES.venues), z.array(VenueSchema), true) ?? [];
  unique("venues", at, venues.map((v) => v.id));
  for (const v of venues) {
    if (!placeIds.has(v.zone)) problems.push(`${at}/venues.json: ${v.id} points at unknown zone "${v.zone}"`);
    inside(`venue ${v.id}`, v);
  }

  const events = load(areaFile(id, AREA_FILES.events), EventsFileSchema, true)?.events ?? [];
  unique("events", at, events.map((e) => e.id));
  for (const e of events) {
    if (!kindIds.has(e.kind)) problems.push(`${at}/events.json: ${e.id} uses unknown kind "${e.kind}"`);
    if (e.zone !== "unknown" && !everyZone.has(e.zone)) problems.push(`${at}/events.json: ${e.id} points at unknown zone "${e.zone}"`);
  }

  // The ledger of places left out, and the last measurements (lib/schema.ts explains both).
  load(areaFile(id, AREA_FILES.dropped), z.array(DroppedSchema), true);
  load(areaFile(id, AREA_FILES.quality), QualityFileSchema, true);

  const sources = load(areaFile(id, AREA_FILES.sources), z.array(SourceSchema), true) ?? [];
  unique("feeds", at, sources.map((s) => s.id));
  for (const s of sources) if (s.place?.zone && !placeIds.has(s.place.zone)) problems.push(`${at}/sources.json: ${s.id} points at unknown zone "${s.place.zone}"`);
  for (const s of sources) for (const a of s.alsoFor ?? []) if (!ids.includes(a) || a === id) problems.push(`${at}/sources.json: ${s.id} also serves "${a}", which is not another area`);

  // An open area has to be full enough to hand to someone (lib/readiness.ts).
  const ready = readiness(id);
  if (area.status === "open") {
    for (const m of ready.missing) problems.push(`${at}: open, but short of the bar for an open area (${m}). Set "status": "draft" until it is met.`);
    for (const k of ready.emptyKinds) console.warn(`note: ${id} has no place yet for kind "${k}"`);
  }
  summary.push(
    `${id} (${area.status}): ${spots.length} spots, ${recurring.length} recurring, ${annual.length} annual, ${events.length} events, ${places.length} places, ${venues.length} venues, ${sources.length} feeds`,
  );
}

const defaults = areas.filter((a) => a.default);
if (areas.length > 0 && defaults.length !== 1) problems.push(`exactly one area must be marked "default": true (found ${defaults.length})`);
if (defaults[0] && defaults[0].status !== "open") problems.push(`the default area (${defaults[0].id}) must be open`);

for (const n of notes) console.warn(`note: ${n}`);
if (problems.length) {
  console.error(`${problems.length} problem(s):\n` + problems.map((p) => " - " + p).join("\n"));
  process.exit(1);
}
console.log(`data ok: ${kinds.length} kinds, ${areas.length} area(s)\n` + summary.map((s) => " - " + s).join("\n"));
