/**
 * npm run geocode
 *
 * One-time coordinate lookups against OpenStreetMap's Nominatim for the seed
 * catalog (PLAN.md section 6): at most one request a second, a custom
 * User-Agent, and every answer cached in data/geocache.json so nothing is ever
 * asked twice. Events are never geocoded on a schedule; they get a zone from
 * data/places.json instead (section 7).
 *
 * Fills lat/lng on spots and rules that lack them, and writes data/places.json
 * (zone centroids) and data/venues.json from the seeds below.
 */
import fs from "node:fs";
import path from "node:path";
import { USER_AGENT } from "../lib/site";

const DATA = path.join(process.cwd(), "data");
const CACHE_FILE = path.join(DATA, "geocache.json");
// Greater Bay Area: left, top, right, bottom.
const VIEWBOX = "-123.2,38.6,-121.4,36.9";

type Hit = { lat: number; lng: number; name: string } | null;
const cache: Record<string, Hit> = fs.existsSync(CACHE_FILE) ? JSON.parse(fs.readFileSync(CACHE_FILE, "utf8")) : {};
let lastCall = 0;

function saveCache() {
  const sorted = Object.fromEntries(Object.entries(cache).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(CACHE_FILE, JSON.stringify(sorted, null, 2) + "\n");
}

async function lookup(query: string): Promise<Hit> {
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
    viewbox: VIEWBOX,
    bounded: "1",
  })}`;
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, "Accept-Language": "en" } });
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
async function locate(queries: (string | null | undefined)[]): Promise<{ hit: Hit; used: string | null }> {
  for (const q of queries) {
    if (!q) continue;
    const hit = await lookup(q);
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

// ---- zone centroids ---------------------------------------------------------

type Seed = [id: string, name: string, query: string, aliases: string[]];
const PLACE_SEEDS: Seed[] = [
  // Oakland
  ["oakland", "Oakland", "Oakland, California", ["oakland"]],
  ["downtown-oakland", "Downtown Oakland", "Downtown Oakland, Oakland, California", ["downtown oakland"]],
  ["uptown-oakland", "Uptown, Oakland", "Uptown, Oakland, California", ["uptown oakland", "uptown"]],
  ["old-oakland", "Old Oakland", "Old Oakland, Oakland, California", ["old oakland"]],
  ["oakland-chinatown", "Chinatown, Oakland", "Chinatown, Oakland, California", ["oakland chinatown", "oakland's chinatown"]],
  ["jack-london-square", "Jack London Square", "Jack London Square, Oakland, California", ["jack london"]],
  ["lake-merritt", "Lake Merritt", "Lake Merritt, Oakland, California", ["lake merritt", "lakeside park"]],
  ["grand-lake", "Grand Lake, Oakland", "Grand Lake Theatre, Oakland, California", ["grand lake", "lakeshore"]],
  ["temescal", "Temescal, Oakland", "Temescal, Oakland, California", ["temescal"]],
  ["rockridge", "Rockridge, Oakland", "Rockridge, Oakland, California", ["rockridge"]],
  ["piedmont-avenue", "Piedmont Avenue, Oakland", "Piedmont Avenue, Oakland, California", ["piedmont ave"]],
  ["fruitvale", "Fruitvale, Oakland", "Fruitvale, Oakland, California", ["fruitvale"]],
  ["dimond", "Dimond, Oakland", "Dimond District, Oakland, California", ["dimond"]],
  ["laurel", "Laurel, Oakland", "Laurel, Oakland, California", ["laurel district"]],
  ["montclair", "Montclair, Oakland", "Montclair, Oakland, California", ["montclair"]],
  ["west-oakland", "West Oakland", "West Oakland, Oakland, California", ["west oakland"]],
  ["east-oakland", "East Oakland", "East Oakland, Oakland, California", ["east oakland"]],
  // Berkeley
  ["berkeley", "Berkeley", "Berkeley, California", ["berkeley"]],
  ["downtown-berkeley", "Downtown Berkeley", "Downtown Berkeley, Berkeley, California", ["downtown berkeley"]],
  ["north-berkeley", "North Berkeley", "North Berkeley, Berkeley, California", ["north berkeley", "gourmet ghetto"]],
  ["south-berkeley", "South Berkeley", "South Berkeley, Berkeley, California", ["south berkeley"]],
  ["west-berkeley", "West Berkeley", "West Berkeley, Berkeley, California", ["west berkeley"]],
  ["fourth-street-berkeley", "Fourth Street, Berkeley", "Fourth Street, Berkeley, California", ["fourth street", "4th street berkeley"]],
  ["elmwood", "Elmwood, Berkeley", "Elmwood, Berkeley, California", ["elmwood"]],
  ["telegraph-berkeley", "Telegraph Avenue, Berkeley", "Telegraph Avenue, Berkeley, California", ["telegraph ave"]],
  ["uc-berkeley", "UC Berkeley", "Sather Tower, Berkeley, California", ["uc berkeley", "cal campus"]],
  ["berkeley-marina", "Berkeley Marina", "Berkeley Marina, Berkeley, California", ["berkeley marina"]],
  ["solano-avenue", "Solano Avenue", "Solano Avenue, Albany, California", ["solano ave"]],
  // Rest of the East Bay
  ["emeryville", "Emeryville", "Emeryville, California", ["emeryville"]],
  ["alameda", "Alameda", "Alameda City Hall, Alameda, California", ["alameda"]],
  ["albany", "Albany", "Albany, California", ["albany"]],
  ["el-cerrito", "El Cerrito", "El Cerrito, California", ["el cerrito"]],
  ["richmond", "Richmond", "Richmond, California", ["richmond, ca", "(richmond)"]],
  ["point-richmond", "Point Richmond", "Point Richmond, Richmond, California", ["point richmond"]],
  ["piedmont", "Piedmont", "Piedmont, California", ["(piedmont)"]],
  ["san-leandro", "San Leandro", "San Leandro, California", ["san leandro"]],
  ["hayward", "Hayward", "Hayward, California", ["hayward"]],
  ["castro-valley", "Castro Valley", "Castro Valley, California", ["castro valley"]],
  ["orinda", "Orinda", "Orinda, California", ["orinda"]],
  ["lafayette", "Lafayette", "Lafayette, California", ["lafayette"]],
  ["walnut-creek", "Walnut Creek", "Walnut Creek, California", ["walnut creek"]],
  ["concord", "Concord", "Concord, California", ["concord"]],
  ["pleasanton", "Pleasanton", "Pleasanton, California", ["pleasanton"]],
  ["livermore", "Livermore", "Livermore, California", ["livermore"]],
  ["fremont", "Fremont", "Fremont, California", ["fremont"]],
  ["martinez", "Martinez", "Martinez, California", ["martinez"]],
  ["vallejo", "Vallejo", "Vallejo, California", ["vallejo"]],
  // San Francisco
  ["san-francisco", "San Francisco", "San Francisco, California", ["san francisco", "(sf)"]],
  ["sf-union-square", "Union Square, SF", "Union Square, San Francisco, California", ["union square", "downtown san francisco", "downtown sf"]],
  ["sf-soma", "SoMa, SF", "South of Market, San Francisco, California", ["soma", "south of market", "yerba buena"]],
  ["sf-mission", "Mission District, SF", "Mission District, San Francisco, California", ["mission district", "the mission"]],
  ["sf-castro", "Castro, SF", "Castro District, San Francisco, California", ["castro"]],
  ["sf-haight", "Haight-Ashbury, SF", "Haight-Ashbury, San Francisco, California", ["haight"]],
  ["sf-golden-gate-park", "Golden Gate Park", "Golden Gate Park, San Francisco, California", ["golden gate park"]],
  ["sf-richmond-district", "Richmond District, SF", "Richmond District, San Francisco, California", ["richmond district", "inner richmond", "outer richmond"]],
  ["sf-sunset", "Sunset District, SF", "Sunset District, San Francisco, California", ["sunset district", "inner sunset", "outer sunset"]],
  ["sf-north-beach", "North Beach, SF", "North Beach, San Francisco, California", ["north beach"]],
  ["sf-chinatown", "Chinatown, SF", "Chinatown, San Francisco, California", ["sf chinatown", "san francisco chinatown"]],
  ["sf-fishermans-wharf", "Fisherman's Wharf, SF", "Fisherman's Wharf, San Francisco, California", ["fisherman's wharf", "pier 39"]],
  ["sf-embarcadero", "Embarcadero, SF", "Ferry Building, San Francisco, California", ["embarcadero", "ferry building"]],
  ["sf-marina", "Marina District, SF", "Marina District, San Francisco, California", ["marina district", "fort mason"]],
  ["sf-presidio", "Presidio, SF", "Presidio of San Francisco, California", ["presidio"]],
  ["sf-hayes-valley", "Hayes Valley, SF", "Hayes Valley, San Francisco, California", ["hayes valley"]],
  ["sf-civic-center", "Civic Center, SF", "Civic Center, San Francisco, California", ["civic center"]],
  ["sf-dogpatch", "Dogpatch, SF", "Dogpatch, San Francisco, California", ["dogpatch"]],
  ["sf-potrero-hill", "Potrero Hill, SF", "Potrero Hill, San Francisco, California", ["potrero hill"]],
  ["sf-japantown", "Japantown, SF", "Japantown, San Francisco, California", ["japantown"]],
  ["sf-nob-hill", "Nob Hill, SF", "Nob Hill, San Francisco, California", ["nob hill"]],
  ["sf-bayview", "Bayview, SF", "Bayview, San Francisco, California", ["bayview"]],
  ["treasure-island", "Treasure Island", "Treasure Island, San Francisco, California", ["treasure island"]],
  // Marin
  ["sausalito", "Sausalito", "Sausalito, California", ["sausalito"]],
  ["mill-valley", "Mill Valley", "Mill Valley, California", ["mill valley"]],
  ["san-rafael", "San Rafael", "San Rafael, California", ["san rafael"]],
  ["tiburon", "Tiburon", "Tiburon, California", ["tiburon"]],
  // Peninsula and South Bay
  ["daly-city", "Daly City", "Daly City, California", ["daly city"]],
  ["south-san-francisco", "South San Francisco", "South San Francisco, California", ["south san francisco"]],
  ["pacifica", "Pacifica", "Pacifica, California", ["pacifica"]],
  ["san-mateo", "San Mateo", "San Mateo, California", ["san mateo"]],
  ["redwood-city", "Redwood City", "Redwood City, California", ["redwood city"]],
  ["palo-alto", "Palo Alto", "Palo Alto, California", ["palo alto"]],
  ["mountain-view", "Mountain View", "Mountain View, California", ["mountain view"]],
  ["half-moon-bay", "Half Moon Bay", "Half Moon Bay, California", ["half moon bay"]],
  ["san-jose", "San Jose", "San Jose, California", ["san jose"]],
];

// Well-known venues that show up in listings (grows over time by hand).
const VENUE_SEEDS: [name: string, query: string, aliases: string[]][] = [
  ["La Pena Cultural Center", "La Pena Cultural Center, Shattuck Avenue, Berkeley, California", ["la pena", "la peña"]],
  ["Freight & Salvage", "Freight & Salvage, Addison Street, Berkeley, California", ["freight & salvage", "freight and salvage", "the freight"]],
  ["Fox Theater", "Fox Oakland Theatre, Telegraph Avenue, Oakland, California", ["fox theater", "fox oakland"]],
  ["Greek Theatre", "Hearst Greek Theatre, Berkeley, California", ["greek theatre", "greek theater"]],
  ["The UC Theatre", "UC Theatre, University Avenue, Berkeley, California", ["uc theatre", "uc theater"]],
  ["Yoshi's", "Yoshi's, Embarcadero West, Oakland, California", ["yoshi's"]],
  ["The New Parkway Theater", "474 24th Street, Oakland, California", ["new parkway"]],
  ["Oakland Museum of California", "Oakland Museum of California, Oak Street, Oakland, California", ["oakland museum of california", "omca"]],
  ["Berkeley Repertory Theatre", "Berkeley Repertory Theatre, Addison Street, Berkeley, California", ["berkeley rep"]],
  ["SFJAZZ Center", "SFJAZZ Center, Franklin Street, San Francisco, California", ["sfjazz"]],
  ["The Fillmore", "The Fillmore, Geary Boulevard, San Francisco, California", ["the fillmore"]],
  ["Great American Music Hall", "Great American Music Hall, O'Farrell Street, San Francisco, California", ["great american music hall"]],
  ["The Chapel", "The Chapel, Valencia Street, San Francisco, California", ["the chapel"]],
  ["Punch Line Comedy Club", "Punch Line, Battery Street, San Francisco, California", ["punch line"]],
  ["Cobb's Comedy Club", "Cobb's Comedy Club, Columbus Avenue, San Francisco, California", ["cobb's"]],
  ["Fort Mason Center", "Fort Mason Center, San Francisco, California", ["fort mason"]],
  ["Yerba Buena Gardens", "Yerba Buena Gardens, San Francisco, California", ["yerba buena gardens"]],
  ["Stern Grove", "Sigmund Stern Grove, San Francisco, California", ["stern grove"]],
  ["Children's Fairyland", "Children's Fairyland, Oakland, California", ["fairyland"]],
  ["Chabot Space and Science Center", "Chabot Space and Science Center, Skyline Boulevard, Oakland, California", ["chabot space"]],
];

// ---- run ----------------------------------------------------------------------

type Located = { id: string; name: string; city?: string; address?: string | null; venue?: string | null; geocodeQuery?: string | null; lat?: number; lng?: number };

async function main() {
  const problems: string[] = [];

  // 1. zones
  const places: { id: string; name: string; aliases: string[]; lat: number; lng: number }[] = [];
  for (const [id, name, query, aliases] of PLACE_SEEDS) {
    const { hit } = await locate([query]);
    if (!hit) {
      problems.push(`place not found: ${id} ("${query}")`);
      continue;
    }
    places.push({ id, name, aliases, lat: hit.lat, lng: hit.lng });
  }
  fs.writeFileSync(path.join(DATA, "places.json"), JSON.stringify(places, null, 2) + "\n");
  const cityPoint = (city?: string) => places.find((p) => p.name.toLowerCase() === city?.toLowerCase());
  const nearestZone = (p: { lat: number; lng: number }) =>
    [...places].sort((a, b) => km(a, p) - km(b, p))[0]?.id ?? "oakland";

  // 2. spots and rules
  const files = [
    ...fs.readdirSync(path.join(DATA, "spots")).map((f) => path.join(DATA, "spots", f)),
    path.join(DATA, "recurring.json"),
    path.join(DATA, "annual.json"),
  ].filter((f) => f.endsWith(".json") && fs.existsSync(f));

  const venues: { id: string; name: string; aliases: string[]; zone: string; lat: number; lng: number }[] = [];
  for (const file of files) {
    const items = JSON.parse(fs.readFileSync(file, "utf8")) as Located[];
    for (const it of items) {
      if (typeof it.lat !== "number" || typeof it.lng !== "number") {
        const { hit, used } = await locate([
          it.geocodeQuery,
          it.address && it.city ? `${it.address}, ${it.city}, California` : null,
          it.city ? `${it.venue ?? it.name}, ${it.city}, California` : null,
        ]);
        if (!hit) {
          problems.push(`NOT FOUND ${path.basename(file)} ${it.id} ("${it.geocodeQuery}")`);
          continue;
        }
        it.lat = hit.lat;
        it.lng = hit.lng;
        if (used !== it.geocodeQuery) problems.push(`fallback query for ${it.id}: "${used}" -> ${hit.name}`);
      }
      const city = cityPoint(it.city);
      if (city && km(city, { lat: it.lat, lng: it.lng }) > 14) {
        problems.push(`far from ${it.city} (${km(city, { lat: it.lat, lng: it.lng }).toFixed(0)} km): ${it.id} -> ${cache[it.geocodeQuery ?? ""]?.name ?? ""}`);
      }
    }
    fs.writeFileSync(file, JSON.stringify(items, null, 2) + "\n");
  }

  // 3. venues for matching listings to a zone
  for (const [name, query, aliases] of VENUE_SEEDS) {
    const { hit } = await locate([query]);
    if (!hit) {
      problems.push(`venue not found: ${name}`);
      continue;
    }
    const id = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    venues.push({ id, name, aliases, zone: nearestZone(hit), lat: hit.lat, lng: hit.lng });
  }
  fs.writeFileSync(path.join(DATA, "venues.json"), JSON.stringify(venues, null, 2) + "\n");

  saveCache();
  console.log(`${places.length} places, ${venues.length} venues, ${Object.keys(cache).length} cached lookups`);
  if (problems.length) console.log("\nTo review:\n" + problems.map((p) => " - " + p).join("\n"));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
