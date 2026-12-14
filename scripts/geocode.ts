/**
 * npm run geocode              every area
 * npm run geocode -- chico     one area
 * npm run geocode -- chico --zones-only   its zones and venues only (spots and rules untouched)
 * npm run geocode -- chico --spots-only   everything but the calendar files
 *
 * One-time coordinate lookups against OpenStreetMap's Nominatim (PLAN.md section 6):
 * at most one request a second, a custom User-Agent, and every answer cached in
 * data/geocache.json so nothing is ever asked twice. Events are never geocoded on
 * a schedule; they get a zone from the area's places.json instead (section 7).
 *
 * In each area it fills the lat/lng that are missing: on zones (places.json), on
 * venues (venues.json, which also get their nearest zone), and on spots and rules.
 * Each is looked for inside the area's own box, so a street name that exists in
 * two towns is found in the right one. Nothing that already has a point is touched.
 */
import fs from "node:fs";
import path from "node:path";
import { AREA_FILES, DATA_DIR, areaFile, areaIds, inBox, readArea, shown, spotFiles } from "../lib/areas";
import type { Area } from "../lib/schema";
import { USER_AGENT } from "../lib/site";

const CACHE_FILE = path.join(DATA_DIR, "geocache.json");

type Hit = { lat: number; lng: number; name: string } | null;
const cache: Record<string, Hit> = fs.existsSync(CACHE_FILE) ? JSON.parse(fs.readFileSync(CACHE_FILE, "utf8")) : {};
let lastCall = 0;

function saveCache() {
  const sorted = Object.fromEntries(Object.entries(cache).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(CACHE_FILE, JSON.stringify(sorted, null, 2) + "\n");
}

async function lookup(query: string, area: Area): Promise<Hit> {
  const key = query.trim();
  if (key in cache) return cache[key];
  const wait = lastCall + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();
  const url = `https://nominatim.openstreetmap.org/search?${new URLSearchParams({
    q: key,
    format: "jsonv2",
    limit: "1",
    countrycodes: "us",
    // left, top, right, bottom
    viewbox: `${area.box.west},${area.box.north},${area.box.east},${area.box.south}`,
    bounded: "1",
  })}`;
  // A busy server answers 503 (or 429): back off a minute and ask again, three times at most.
  let res = await fetch(url, { headers: { "User-Agent": USER_AGENT, "Accept-Language": "en" } });
  for (let tries = 0; (res.status === 503 || res.status === 429) && tries < 3; tries++) {
    console.warn(`Nominatim answered ${res.status}; waiting a minute`);
    await new Promise((r) => setTimeout(r, 60_000));
    lastCall = Date.now();
    res = await fetch(url, { headers: { "User-Agent": USER_AGENT, "Accept-Language": "en" } });
  }
  if (!res.ok) throw new Error(`Nominatim HTTP ${res.status} for "${key}"`);
  const rows = (await res.json()) as { lat: string; lon: string; display_name: string }[];
  const hit: Hit = rows[0]
    ? { lat: Number(Number(rows[0].lat).toFixed(5)), lng: Number(Number(rows[0].lon).toFixed(5)), name: rows[0].display_name }
    : null;
  cache[key] = hit;
  saveCache();
  return hit;
}

/** Try the precise query first, then looser ones. */
async function locate(queries: (string | null | undefined)[], area: Area): Promise<{ hit: Hit; used: string | null }> {
  for (const q of queries) {
    if (!q) continue;
    const hit = await lookup(q, area);
    if (hit) return { hit, used: q };
  }
  return { hit: null, used: null };
}

function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

type Pointed = { lat?: number; lng?: number };
type Zone = Pointed & { id: string; name: string; aliases: string[]; geocodeQuery?: string | null };
type VenueRow = Pointed & { id: string; name: string; aliases: string[]; zone?: string; geocodeQuery?: string | null };
type Located = Pointed & { id: string; name: string; city?: string; address?: string | null; venue?: string | null; geocodeQuery?: string | null };

const has = <T extends Pointed>(p: T): p is T & { lat: number; lng: number } => typeof p.lat === "number" && typeof p.lng === "number";
const readList = <T,>(file: string): T[] => (fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as T[]) : []);
const writeList = (file: string, rows: unknown[]) => fs.writeFileSync(file, JSON.stringify(rows, null, 2) + "\n");

async function geocodeArea(area: Area): Promise<string[]> {
  const problems: string[] = [];
  let filled = 0;

  // 1. zones
  const placesFile = areaFile(area.id, AREA_FILES.places);
  const places = readList<Zone>(placesFile);
  for (const p of places) {
    if (has(p)) continue;
    const { hit } = await locate([p.geocodeQuery, `${p.name}, California`], area);
    if (!hit) {
      problems.push(`zone not found: ${p.id} ("${p.geocodeQuery ?? p.name}")`);
      continue;
    }
    p.lat = hit.lat;
    p.lng = hit.lng;
    filled++;
  }
  if (places.length) writeList(placesFile, places);
  const zones = places.filter(has);
  const cityPoint = (city?: string) => zones.find((p) => p.name.toLowerCase() === city?.toLowerCase());
  const nearestZone = (p: { lat: number; lng: number }) => [...zones].sort((a, b) => km(a, p) - km(b, p))[0]?.id;

  // 2. spots and rules (left alone with --zones-only, while researchers are still writing them)
  const zonesOnly = process.argv.includes("--zones-only");
  // --spots-only leaves the calendar files alone (while the calendar researcher is writing them).
  const rules = process.argv.includes("--spots-only") ? [] : [areaFile(area.id, AREA_FILES.recurring), areaFile(area.id, AREA_FILES.annual)];
  const files = zonesOnly ? [] : [...spotFiles(area.id), ...rules].filter((f) => fs.existsSync(f));
  // When OpenStreetMap does not know a house number it answers with the middle of the street, so
  // places far apart on one long road land on one point (in Petaluma, four Carneros wineries on
  // Arnold Drive were put in Glen Ellen). Points shared by addresses whose numbers differ widely are listed.
  const byPoint = new Map<string, { id: string; num: number }[]>();
  for (const file of files) {
    const items = readList<Located>(file);
    for (const it of items) {
      if (!has(it)) {
        let { hit, used } = await locate(
          [it.geocodeQuery, it.address && it.city ? `${it.address}, ${it.city}, California` : null, it.city ? `${it.venue ?? it.name}, ${it.city}, California` : null],
          area,
        );
        if (!hit) {
          // A rural road is often filed under its county, not the town in the mailing address ("Tesla
          // Road, Livermore" is not found; the road alone is). The search is already held to the
          // area's box, so the town can be dropped, as long as the answer is near that town.
          const town = cityPoint(it.city);
          const loose = await locate([it.address ? `${it.address}, California` : null, it.address ? `${it.address.replace(/^\d+\s+/, "")}, California` : null, `${it.venue ?? it.name}, California`], area);
          if (loose.hit && (!town || !has(town) || km(town, loose.hit) <= 15)) ({ hit, used } = loose);
        }
        if (!hit) {
          problems.push(`NOT FOUND ${shown(file)} ${it.id} ("${it.geocodeQuery}")`);
          continue;
        }
        it.lat = hit.lat;
        it.lng = hit.lng;
        filled++;
        if (used !== it.geocodeQuery) problems.push(`fallback query for ${it.id}: "${used}" -> ${hit.name}`);
      }
      if (!has(it)) continue;
      const [, digits, street] = /^\s*(\d+)\s+([A-Za-z]+(?:\s+[A-Za-z]+)?)/.exec(it.address ?? "") ?? [];
      const num = Number(digits);
      if (num) {
        const key = `${it.lat.toFixed(4)},${it.lng.toFixed(4)} on ${street.toLowerCase()}`;
        byPoint.set(key, [...(byPoint.get(key) ?? []), { id: it.id, num }]);
      }
      if (!inBox(area, it)) problems.push(`outside the area's box: ${it.id} at ${it.lat}, ${it.lng}`);
      const city = cityPoint(it.city);
      if (city && has(city) && km(city, it) > 14) {
        problems.push(`far from ${it.city} (${km(city, it).toFixed(0)} km): ${it.id} -> ${cache[it.geocodeQuery ?? ""]?.name ?? ""}`);
      }
    }
    writeList(file, items);
  }
  for (const [point, at] of byPoint) {
    const nums = at.map((a) => a.num);
    if (at.length > 1 && Math.max(...nums) - Math.min(...nums) > 200) {
      problems.push(`one point for addresses far apart (the middle of a street?): ${at.map((a) => `${a.id} (${a.num})`).join(", ")} at ${point}`);
    }
  }

  // 3. venues, for matching listings to a zone
  const venuesFile = areaFile(area.id, AREA_FILES.venues);
  const venues = readList<VenueRow>(venuesFile);
  for (const v of venues) {
    if (!has(v)) {
      const { hit } = await locate([v.geocodeQuery], area);
      if (!hit) {
        problems.push(`venue not found: ${v.name}`);
        continue;
      }
      v.lat = hit.lat;
      v.lng = hit.lng;
      filled++;
    }
    if (!v.zone && has(v)) v.zone = nearestZone(v);
  }
  if (venues.length) writeList(venuesFile, venues);

  console.log(`${area.id}: ${places.length} zones, ${venues.length} venues, ${filled} point(s) filled`);
  return problems.map((p) => `${area.id}: ${p}`);
}

async function main() {
  const only = process.argv.slice(2).filter((a) => !a.startsWith("-"));
  const ids = only.length ? only : areaIds();
  const problems: string[] = [];
  for (const id of ids) problems.push(...(await geocodeArea(readArea(id))));
  saveCache();
  console.log(`${Object.keys(cache).length} cached lookups`);
  if (problems.length) console.log("\nTo review:\n" + problems.map((p) => " - " + p).join("\n"));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
