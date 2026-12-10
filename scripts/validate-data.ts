/**
 * npm run validate
 * Checks every data file against the schemas in lib/schema.ts, plus the rules a
 * schema cannot express. Runs in CI on every push; exits 1 on any problem.
 */
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { spotFiles } from "../lib/catalog";
import {
  AnnualSchema,
  EventsFileSchema,
  HiddenSchema,
  KindSchema,
  PlaceSchema,
  RecurringSchema,
  SpotSchema,
  VenueSchema,
} from "../lib/schema";

const DATA = path.join(process.cwd(), "data");
const problems: string[] = [];

function load<T extends z.ZodType>(file: string, schema: T): z.infer<T> | null {
  const full = path.join(DATA, file);
  if (!fs.existsSync(full)) {
    problems.push(`${file}: missing`);
    return null;
  }
  const raw = fs.readFileSync(full, "utf8");
  // House rule: no em or en dashes anywhere a person might read them.
  const dash = raw.match(/[\u2012-\u2015]/);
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

function unique(label: string, ids: string[]) {
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) problems.push(`${label}: duplicate id "${id}"`);
    seen.add(id);
  }
}

const kinds = load("kinds.json", z.array(KindSchema)) ?? [];
const kindIds = new Set(kinds.map((k) => k.id));
unique("kinds.json", kinds.map((k) => k.id));

const spots = spotFiles().flatMap((f) => (load(f, z.array(SpotSchema)) ?? []).map((s) => ({ ...s, file: f })));
unique("spots", spots.map((s) => s.id));
for (const s of spots) {
  for (const k of s.kinds) if (!kindIds.has(k)) problems.push(`${s.file}: ${s.id} uses unknown kind "${k}"`);
  if (s.tips && s.tips.trim().split(/\s+/).length > 15) problems.push(`${s.file}: ${s.id} tips are over 15 words`);
}

const recurring = load("recurring.json", z.array(RecurringSchema)) ?? [];
const annual = load("annual.json", z.array(AnnualSchema)) ?? [];
unique("rules", [...recurring, ...annual].map((r) => r.id));
for (const r of [...recurring, ...annual]) {
  if (!kindIds.has(r.kind)) problems.push(`rule ${r.id} uses unknown kind "${r.kind}"`);
  if (r.summary.trim().split(/\s+/).length > 20) problems.push(`rule ${r.id} summary is over 20 words`);
}
for (const r of annual) {
  if (r.nextDates?.end && r.nextDates.end < r.nextDates.start) problems.push(`annual ${r.id}: ends before it starts`);
}

const places = load("places.json", z.array(PlaceSchema)) ?? [];
unique("places.json", places.map((p) => p.id));
const placeIds = new Set(places.map((p) => p.id));
const venues = load("venues.json", z.array(VenueSchema)) ?? [];
unique("venues.json", venues.map((v) => v.id));
for (const v of venues) if (!placeIds.has(v.zone)) problems.push(`venues.json: ${v.id} points at unknown zone "${v.zone}"`);

const events = load("events.json", EventsFileSchema)?.events ?? [];
unique("events.json", events.map((e) => e.id));
for (const e of events) {
  if (!kindIds.has(e.kind)) problems.push(`events.json: ${e.id} uses unknown kind "${e.kind}"`);
  if (e.zone !== "unknown" && !placeIds.has(e.zone)) problems.push(`events.json: ${e.id} points at unknown zone "${e.zone}"`);
}
load("hidden.json", HiddenSchema);

// Every kind that needs a place should have at least one.
for (const k of kinds) {
  if (k.source !== "spots") continue;
  if (!spots.some((s) => s.kinds.includes(k.id) && s.status === "active")) console.warn(`note: no active spot yet for kind "${k.id}"`);
}

if (problems.length) {
  console.error(`${problems.length} problem(s):\n` + problems.map((p) => " - " + p).join("\n"));
  process.exit(1);
}
console.log(
  `data ok: ${kinds.length} kinds, ${spots.length} spots, ${recurring.length} recurring, ${annual.length} annual, ${events.length} events, ${places.length} places, ${venues.length} venues`,
);
