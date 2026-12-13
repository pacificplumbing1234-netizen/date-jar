/**
 * npm run food:find -- chico              candidates for one area's places to eat and drink
 * npm run food:find -- chico --radius 30  look further out (km from the start point, 50 at most)
 *
 * The first step of filling a new area's food (docs/new-area.md): a handful of date-shaped
 * searches on Google Maps, through its Places API, around the area's start point. A place is
 * listed only when it clears the area's bar (lib/quality.ts), is trading, has a website of its
 * own, and is not in the catalog already.
 *
 * The result is a working list, not data: it goes to .cache/ (git-ignored) with each place's
 * Google id, name and website and nothing else. A person or an agent then opens each website,
 * writes the spot from that page (house rule: facts from the official page only), and deletes
 * the list. The ratings themselves are never written anywhere.
 *
 * Cost: one "Text Search Enterprise" call per page of results, 14 at most for an area. Google
 * gives 1,000 a month free. Needs GOOGLE_PLACES_API_KEY.
 */
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { DATA_DIR, readArea, spotFiles } from "../lib/areas";
import { foodBar, sameName } from "../lib/quality";
import { SpotSchema } from "../lib/schema";

try {
  process.loadEnvFile(".env.local");
} catch {
  // No local env file: the key comes from the environment.
}

/** What two people look for, and the kind of date each search feeds. */
const SEARCHES: [query: string, kind: string][] = [
  ["restaurant for a date night", "new-restaurant"],
  ["brunch", "brunch"],
  ["bakery, ice cream or dessert", "dessert-crawl"],
  ["wine bar", "wine-cider-tasting"],
  ["winery, cidery or brewery tasting room", "wine-cider-tasting"],
  ["cooking class", "cooking-class"],
  ["casual local food, counter service", "cheap-eats-crawl"],
];
const PAGES = 2;
const MASK = "places.id,places.displayName,places.formattedAddress,places.rating,places.userRatingCount,places.businessStatus,places.websiteUri,places.primaryType,nextPageToken";

type Found = {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  rating?: number;
  userRatingCount?: number;
  businessStatus?: string;
  websiteUri?: string;
  primaryType?: string;
};

async function main() {
  const args = process.argv.slice(2);
  const id = args.find((a, i) => !a.startsWith("-") && args[i - 1] !== "--radius");
  if (!id) throw new Error("say which area: npm run food:find -- <area id>");
  const key = process.env.GOOGLE_PLACES_API_KEY?.trim();
  if (!key) {
    console.log("[food] GOOGLE_PLACES_API_KEY is not set, so nothing was asked (docs/new-area.md, \"The rating key\").");
    return;
  }
  const at = args.indexOf("--radius");
  const radiusKm = Math.min(50, at >= 0 ? Number(args[at + 1]) : 20);
  if (!Number.isFinite(radiusKm) || radiusKm <= 0) throw new Error("--radius needs a number of km");
  const area = readArea(id);
  const bar = foodBar(area);
  const have = spotFiles(id).flatMap((f) => z.array(SpotSchema).parse(JSON.parse(fs.readFileSync(f, "utf8"))));

  const out = new Map<string, { search: string; kind: string; placeId: string; name: string; address: string | null; website: string; type: string | null }>();
  let calls = 0;
  for (const [query, kind] of SEARCHES) {
    let pageToken: string | undefined;
    for (let page = 0; page < PAGES; page++) {
      const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": MASK },
        body: JSON.stringify({
          textQuery: query,
          pageSize: 20,
          // The service only filters in half stars, so ask for 4 and up and hold the real line below.
          minRating: Math.floor(bar.minRating * 2) / 2,
          locationBias: { circle: { center: { latitude: area.start.lat, longitude: area.start.lng }, radius: radiusKm * 1000 } },
          ...(pageToken ? { pageToken } : {}),
        }),
      });
      calls++;
      if (!res.ok) throw new Error(`Google answered HTTP ${res.status} for "${query}"`);
      const json = (await res.json()) as { places?: Found[]; nextPageToken?: string };
      for (const p of json.places ?? []) {
        if (!p.id || !p.displayName?.text || !p.websiteUri) continue;
        if (p.businessStatus !== "OPERATIONAL") continue;
        if ((p.rating ?? 0) < bar.minRating || (p.userRatingCount ?? 0) < bar.minReviews) continue;
        if (have.some((s) => s.googlePlaceId === p.id || sameName(s.name, p.displayName!.text!))) continue;
        if (!out.has(p.id)) out.set(p.id, { search: query, kind, placeId: p.id, name: p.displayName.text, address: p.formattedAddress ?? null, website: p.websiteUri, type: p.primaryType ?? null });
      }
      pageToken = json.nextPageToken;
      if (!pageToken) break;
    }
  }

  const file = path.join(path.dirname(DATA_DIR), ".cache", `food-candidates-${id}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify([...out.values()], null, 2) + "\n");
  console.log(`[food] ${out.size} candidate(s) clear the bar within about ${radiusKm} km of ${area.start.label} (${calls} search calls).`);
  console.log(`[food] Working list: .cache/food-candidates-${id}.json. Open each website, write the spot from that page, then delete the list.`);
}

main().catch((err) => {
  console.error(`[food] FAILED: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
