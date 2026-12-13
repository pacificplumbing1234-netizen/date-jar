/**
 * npm run ratings                 look at the food places that have waited longest (25 a run at most)
 * npm run ratings -- chico        one area only
 * npm run ratings -- --max 40     a different ceiling for this run
 * npm run ratings -- --dry        ask and print the verdicts, write nothing
 *
 * Holds every place to eat or drink to the bar in lib/quality.ts: its public rating on
 * Google Maps, read through Google's own Places API with a key Blake made (never by
 * reading Google's pages, which its terms do not allow). Needs GOOGLE_PLACES_API_KEY in
 * .env.local or as a GitHub Actions secret; without it nothing is asked and nothing changes.
 *
 * What is kept: the place's Google id (which Google's terms allow keeping) and our own
 * verdict with the day. What is never kept, printed or committed: the rating and the
 * number of reviews. They live in memory for one comparison.
 *
 * Cost: each place checked is one "Place Details Enterprise" call. Google gives 1,000 of
 * those a month free; 25 a day is about 760. Finding a place's id the first time is one
 * "Text Search Pro" call (5,000 a month free). So the ceiling keeps the whole thing free
 * however many areas there are, and a place is simply looked at a day or two later.
 */
import fs from "node:fs";
import { listAreas, shown, spotFiles } from "../lib/areas";
import { dueForCheck, foodBar, isFoodPlace, judge, openedDaysAgo, sameName, type Reading } from "../lib/quality";
import { KindSchema, type Kind, type Quality } from "../lib/schema";
import { z } from "zod";
import path from "node:path";
import { DATA_DIR } from "../lib/areas";

try {
  process.loadEnvFile(".env.local");
} catch {
  // No local env file: the key comes from the environment (a GitHub Actions secret).
}

const API = "https://places.googleapis.com/v1";
const KEY = process.env.GOOGLE_PLACES_API_KEY?.trim();
const args = process.argv.slice(2);
const DRY = args.includes("--dry");
const maxAt = args.indexOf("--max");
const MAX = maxAt >= 0 ? Number(args[maxAt + 1]) : 25;
const only = args.filter((a, i) => !a.startsWith("-") && args[i - 1] !== "--max");

/** The spot as its file holds it: only the fields this script reads or writes are named. */
type Row = {
  id: string;
  name: string;
  kinds: string[];
  city: string;
  address?: string | null;
  lat?: number;
  lng?: number;
  opened?: string | null;
  status: string;
  googlePlaceId?: string | null;
  quality?: Quality | null;
};

class Stop extends Error {
  constructor(
    message: string,
    /** true when the key itself is refused, which someone has to fix */
    readonly fatal: boolean,
  ) {
    super(message);
  }
}

async function call(url: string, mask: string, body?: unknown): Promise<Record<string, unknown> | null> {
  const res = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": KEY!, "X-Goog-FieldMask": mask },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 404) return null;
  if (res.status === 429) throw new Stop("the day's allowance is used up: the rest wait for the next run", false);
  if (res.status === 401 || res.status === 403) throw new Stop(`Google refused the key (HTTP ${res.status}). Check that the Places API (New) is switched on for it and that billing is set up.`, true);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as Record<string, unknown>;
}

const km = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) =>
  Math.hypot((a.lat - b.lat) * 111, (a.lng - b.lng) * 111 * Math.cos((a.lat * Math.PI) / 180));

/** The place's id, asked for by name and address near our own map point, and kept only when the name and the spot agree. */
async function findId(spot: Row): Promise<string | null> {
  const got = await call(`${API}/places:searchText`, "places.id,places.displayName,places.location", {
    textQuery: [spot.name.replace(/\([^)]*\)/g, "").trim(), spot.address, spot.city, "CA"].filter(Boolean).join(", "),
    pageSize: 5,
    ...(typeof spot.lat === "number" && typeof spot.lng === "number"
      ? { locationBias: { circle: { center: { latitude: spot.lat, longitude: spot.lng }, radius: 800 } } }
      : {}),
  });
  type Found = { id?: string; displayName?: { text?: string }; location?: { latitude?: number; longitude?: number } };
  for (const p of (got?.places as Found[] | undefined) ?? []) {
    if (!p.id || !p.displayName?.text || !sameName(spot.name, p.displayName.text)) continue;
    const near =
      typeof spot.lat !== "number" || typeof spot.lng !== "number" || p.location?.latitude == null || p.location.longitude == null
        ? true
        : km({ lat: spot.lat, lng: spot.lng }, { lat: p.location.latitude, lng: p.location.longitude }) <= 0.6;
    if (near) return p.id;
  }
  return null;
}

async function read(placeId: string): Promise<Reading | null> {
  const got = await call(`${API}/places/${encodeURIComponent(placeId)}`, "id,rating,userRatingCount,businessStatus");
  if (!got) return null;
  const status = got.businessStatus;
  return {
    rating: typeof got.rating === "number" ? got.rating : null,
    reviews: typeof got.userRatingCount === "number" ? got.userRatingCount : null,
    status: status === "OPERATIONAL" || status === "CLOSED_TEMPORARILY" || status === "CLOSED_PERMANENTLY" ? status : null,
  };
}

const WORDS: Record<Quality["verdict"], string> = {
  pass: "clears the bar",
  new: "clears the bar for a new place",
  below: "is under the bar",
  few: "has too few reviews to say",
  closed: "is marked closed",
  missing: "was not found: a person should look",
};

async function main() {
  if (!KEY) {
    console.log("[ratings] GOOGLE_PLACES_API_KEY is not set, so nothing was checked. Food places stay as they are (docs/new-area.md, \"The rating key\").");
    return;
  }
  if (!Number.isFinite(MAX) || MAX < 0) throw new Error("--max needs a number");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const kinds: Kind[] = z.array(KindSchema).parse(JSON.parse(fs.readFileSync(path.join(DATA_DIR, "kinds.json"), "utf8")));

  // Every food place of every area in one line, so the ceiling is shared fairly: longest wait first.
  const files = new Map<string, Row[]>();
  const where = new Map<string, { file: string; area: (typeof areas)[number] }>();
  const areas = listAreas().filter((a) => only.length === 0 || only.includes(a.id));
  const food: Row[] = [];
  for (const area of areas) {
    for (const file of spotFiles(area.id)) {
      const rows = JSON.parse(fs.readFileSync(file, "utf8")) as Row[];
      files.set(file, rows);
      for (const row of rows) {
        if (row.status !== "active" || !isFoodPlace(row, kinds)) continue;
        food.push(row);
        where.set(row.id, { file, area });
      }
    }
  }
  const due = dueForCheck(food, today, MAX);
  console.log(`[ratings] ${food.length} food place(s) in ${areas.length} area(s), ${due.length} to look at now`);

  const changed = new Set<string>();
  const tally: Record<string, number> = {};
  let fatal: string | null = null;
  for (const spot of due) {
    const { file, area } = where.get(spot.id)!;
    try {
      let id = spot.googlePlaceId ?? (await findId(spot));
      let reading = id ? await read(id) : null;
      // An id Google has since retired: look the place up afresh, once.
      if (id && !reading) {
        id = await findId(spot);
        reading = id ? await read(id) : null;
      }
      const was = spot.quality?.verdict ?? null;
      const verdict = judge(reading, foodBar(area), { openedDaysAgo: openedDaysAgo(spot.opened, today), was });
      tally[verdict] = (tally[verdict] ?? 0) + 1;
      const out = verdict === "below" || verdict === "few" || verdict === "closed";
      console.log(`[ratings] ${area.id} ${spot.id} ${WORDS[verdict]}${was && was !== verdict ? ` (was: ${was})` : ""}${out ? ". It is left out of the jar." : ""}`);
      if (id) spot.googlePlaceId = id;
      else delete spot.googlePlaceId;
      spot.quality = { checked: today, verdict };
      changed.add(file);
    } catch (err) {
      if (err instanceof Stop) {
        console.warn(`[ratings] stopped: ${err.message}`);
        if (err.fatal) fatal = err.message;
        break;
      }
      // One place failing (a network blip) is tried again next run.
      console.warn(`[ratings] ${spot.id} could not be checked (${err instanceof Error ? err.message : err})`);
    }
  }

  if (DRY) console.log("[ratings] dry run: nothing written");
  else for (const file of changed) {
    fs.writeFileSync(file, JSON.stringify(files.get(file), null, 2) + "\n");
    console.log(`[ratings] wrote ${shown(file)}`);
  }
  console.log(`[ratings] ${Object.entries(tally).map(([v, n]) => `${n} ${v}`).join(", ") || "nothing checked"}`);
  if (fatal) process.exit(1);
}

main().catch((err) => {
  console.error(`[ratings] FAILED: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
