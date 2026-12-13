/**
 * npm run area:check                 how full every area is, against the bar for opening one
 * npm run area:check -- chico        one area
 * npm run area:new -- chico --name "Chico" --covers "Chico, Paradise and Oroville" --wide "Butte County" \
 *     --square "Chico City Plaza, Chico, California" --label "downtown Chico" [--reach 60]
 *
 * `new` makes the folder for an area with its files empty and its status "draft". The square
 * is a public place (a plaza, a town hall) that stands in for home until someone sets theirs:
 * it is looked up once on OpenStreetMap. The area's box is drawn `reach` km around it. The whole
 * recipe, in order, is docs/new-area.md.
 */
import fs from "node:fs";
import { AREA_FILES, areaDir, areaFile, areaIds } from "../lib/areas";
import { AIM, OPEN_BAR, readiness } from "../lib/readiness";
import { AreaSchema } from "../lib/schema";
import { USER_AGENT } from "../lib/site";

function check(only: string[]) {
  const ids = only.length ? only : areaIds();
  for (const id of ids) {
    const r = readiness(id);
    const c = r.counts;
    const line = (label: string, have: number, want?: number) =>
      console.log(`  ${want === undefined || have >= want ? "ok  " : "SHORT"} ${label}: ${have}${want === undefined ? "" : ` (needs ${want})`}`);
    console.log(`\n${id} (${r.status})`);
    line("places", c.places, OPEN_BAR.places);
    line("kinds of date with a place", c.kinds, OPEN_BAR.kinds);
    line("places to eat or drink that clear the rating bar", c.food, OPEN_BAR.food);
    line("places outdoors", c.outdoors, OPEN_BAR.outdoors);
    line("repeating or seasonal events", c.rules, OPEN_BAR.rules);
    line("event feeds switched on", c.feeds, OPEN_BAR.feeds);
    line("zones", c.zones, OPEN_BAR.zones);
    line("dated events listed now", c.events);
    const aim = (label: string, have: number, want: number) => console.log(`  ${have >= want ? "ok  " : "aim  "} ${label}: ${have} (aiming for ${want})`);
    aim("places to eat or drink", c.food, AIM.food);
    aim("hikes", c.hikes, AIM.hikes);
    aim("views", c.views, AIM.views);
    if (c.hikes > c.hikesWithRoute) console.log(`  note  ${c.hikes - c.hikesWithRoute} hike(s) do not name a route yet`);
    if (c.foodUnchecked > 0) console.log(`  note  ${c.foodUnchecked} food place(s) have not had a rating check yet (npm run ratings)`);
    if (r.emptyKinds.length) console.log(`  note  no place yet for: ${r.emptyKinds.join(", ")}`);
    console.log(r.missing.length === 0 ? `  ${r.status === "open" ? "Open, and full enough." : "Full enough to open: set \"status\": \"open\" in its area.json."}` : `  Not ready to open: ${r.missing.length} line(s) short.`);
  }
}

async function create(args: string[]) {
  const id = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
  const opt = (name: string) => {
    const at = args.indexOf(`--${name}`);
    return at >= 0 ? args[at + 1] : undefined;
  };
  const [name, covers, wide, square, label] = ["name", "covers", "wide", "square", "label"].map(opt);
  if (!id || !name || !covers || !wide || !square || !label) {
    throw new Error('usage: npm run area:new -- <id> --name "Chico" --covers "Chico, Paradise and Oroville" --wide "Butte County" --square "Chico City Plaza, Chico, California" --label "downtown Chico" [--reach 60]');
  }
  if (fs.existsSync(areaDir(id))) throw new Error(`data/areas/${id} is already there`);
  const reach = Number(opt("reach") ?? 60);
  if (!Number.isFinite(reach) || reach < 10 || reach > 150) throw new Error("--reach is a number of km, 10 to 150");

  // One lookup, once, with our own User-Agent (Nominatim's usage policy).
  const res = await fetch(`https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q: square, format: "jsonv2", limit: "1", countrycodes: "us" })}`, {
    headers: { "User-Agent": USER_AGENT, "Accept-Language": "en" },
  });
  if (!res.ok) throw new Error(`the lookup failed (HTTP ${res.status})`);
  const hit = ((await res.json()) as { lat: string; lon: string; display_name: string }[])[0];
  if (!hit) throw new Error(`OpenStreetMap does not know "${square}". Try the plaza's name with the town and state.`);
  const lat = Number(Number(hit.lat).toFixed(4));
  const lng = Number(Number(hit.lon).toFixed(4));
  const dLat = reach / 111;
  const dLng = reach / (111 * Math.cos((lat * Math.PI) / 180));
  const round = (n: number) => Number(n.toFixed(2));

  const area = AreaSchema.parse({
    id,
    name,
    covers,
    wideName: wide,
    status: "draft",
    timeZone: "America/Los_Angeles",
    start: { label, lat, lng },
    box: { south: round(lat - dLat), west: round(lng - dLng), north: round(lat + dLat), east: round(lng + dLng) },
    neighbors: [],
  });
  const write = (file: string, value: unknown) => {
    fs.mkdirSync(areaDir(id), { recursive: true });
    fs.writeFileSync(areaFile(id, file), JSON.stringify(value, null, 2) + "\n");
  };
  write(AREA_FILES.area, area);
  for (const f of [AREA_FILES.sources, AREA_FILES.places, AREA_FILES.venues, AREA_FILES.recurring, AREA_FILES.annual]) write(f, []);
  write(AREA_FILES.events, { generatedAt: null, events: [] });
  fs.mkdirSync(areaFile(id, AREA_FILES.spots), { recursive: true });
  for (const f of ["food", "outdoors", "culture-active"]) write(`${AREA_FILES.spots}/${f}.json`, []);
  console.log(`Made data/areas/${id} (draft). Start point: ${hit.display_name} (${lat}, ${lng}). Check that it is a public square.`);
  console.log("Next: docs/new-area.md, step 2.");
}

const [cmd, ...rest] = process.argv.slice(2);
(async () => {
  if (cmd === "check") check(rest.filter((a) => !a.startsWith("-")));
  else if (cmd === "new") await create(rest);
  else throw new Error("npm run area:check, or npm run area:new");
})().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
