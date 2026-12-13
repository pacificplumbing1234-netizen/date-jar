// The rating bar for food places, with made-up readings: no place, rating or review count
// here is real, and none is ever written to a file (lib/quality.ts says why).
import assert from "node:assert/strict";
import test from "node:test";
import { areaIds, defaultArea, listAreas } from "./areas";
import { adoptArea, areaHref, inBox, shareUrl } from "./area";
import { loadCatalog } from "./catalog";
import { clearsBar, DEFAULT_FOOD_BAR, dueForCheck, foodBar, isFoodPlace, judge, openedDaysAgo, sameName, type Reading } from "./quality";
import { OPEN_BAR, readiness } from "./readiness";
import { defaultFilters, runPicker } from "./picker/pick";
import { auditArea, exactUpper, GATES, sourceTier } from "./audit";
import { readAreaData } from "./area-data";
import { defaultSettings } from "./storage";

const bar = DEFAULT_FOOD_BAR;
const open = (rating: number | null, reviews: number | null): Reading => ({ rating, reviews, status: "OPERATIONAL" });
const settled = { openedDaysAgo: null, was: null };

test("the bar: 4.3 from 50 reviews gets a place in", () => {
  assert.equal(judge(open(4.3, 50), bar, settled), "pass");
  assert.equal(judge(open(4.8, 2400), bar, settled), "pass");
  assert.equal(judge(open(4.2, 900), bar, settled), "below");
  // A fine average from a handful of reviews is not yet an average.
  assert.equal(judge(open(4.9, 12), bar, settled), "few");
  assert.equal(judge(open(null, null), bar, settled), "few");
  assert.equal(judge(null, bar, settled), "missing");
});

test("the bar: a new place needs fewer reviews, and is held to the full count once it is old enough", () => {
  assert.equal(judge(open(4.6, 24), bar, { openedDaysAgo: 40, was: null }), "new");
  assert.equal(judge(open(4.6, 12), bar, { openedDaysAgo: 40, was: null }), "few");
  assert.equal(judge(open(4.6, 80), bar, { openedDaysAgo: 40, was: null }), "pass");
  assert.equal(judge(open(4.6, 24), bar, { openedDaysAgo: 400, was: "new" }), "few");
  assert.equal(openedDaysAgo("2026-11-01", "2026-12-13"), 42);
  assert.equal(openedDaysAgo("2026-11", "2026-12-13"), 28);
  assert.equal(openedDaysAgo(null, "2026-12-13"), null);
});

test("the bar: a place already in is not dropped for sitting on the line", () => {
  assert.equal(judge(open(4.2, 300), bar, { openedDaysAgo: null, was: "pass" }), "pass");
  assert.equal(judge(open(4.1, 300), bar, { openedDaysAgo: null, was: "pass" }), "below");
  // One that was out has to clear the full bar to come back.
  assert.equal(judge(open(4.2, 300), bar, { openedDaysAgo: null, was: "below" }), "below");
});

test("the bar: a place the service says has shut is out, whatever its stars", () => {
  assert.equal(judge({ rating: 4.9, reviews: 800, status: "CLOSED_PERMANENTLY" }, bar, settled), "closed");
  assert.equal(judge({ rating: 4.9, reviews: 800, status: "CLOSED_TEMPORARILY" }, bar, settled), "closed");
});

test("the bar never empties the jar on its own: unchecked and unfound places stay", () => {
  assert.equal(clearsBar({ quality: null }), true);
  assert.equal(clearsBar({}), true);
  for (const [verdict, stays] of [["pass", true], ["new", true], ["missing", true], ["below", false], ["few", false], ["closed", false]] as const) {
    assert.equal(clearsBar({ quality: { checked: "2026-12-01", verdict } }), stays, verdict);
  }
});

test("an area may ask for fewer reviews, and keeps the rest of the bar", () => {
  assert.deepEqual(foodBar({ foodBar: { minReviews: 30 } }), { ...DEFAULT_FOOD_BAR, minReviews: 30 });
  assert.deepEqual(foodBar({}), DEFAULT_FOOD_BAR);
});

test("a run looks at the places that have waited longest, and no more than its ceiling", () => {
  const spots = [
    { id: "a", quality: { checked: "2026-12-10", verdict: "pass" as const } }, // three days ago: not due
    { id: "b", quality: { checked: "2026-10-01", verdict: "pass" as const } },
    { id: "c", quality: null },
    { id: "d", quality: { checked: "2026-11-01", verdict: "below" as const } },
  ];
  assert.deepEqual(dueForCheck(spots, "2026-12-13", 10).map((s) => s.id), ["c", "b", "d"]);
  assert.deepEqual(dueForCheck(spots, "2026-12-13", 2).map((s) => s.id), ["c", "b"]);
  assert.deepEqual(dueForCheck(spots, "2026-12-13", 0), []);
});

test("an id is only kept when the two names are the same place", () => {
  assert.equal(sameName("Blue Door Noodles (night market start)", "Blue Door Noodles"), true);
  assert.equal(sameName("Cafe Lumen", "Lumen Café & Bar"), true);
  assert.equal(sameName("The Copper Kettle Tea Room", "Copper Kettle"), true);
  assert.equal(sameName("Blue Door Noodles", "Blue Door Hardware"), false);
  assert.equal(sameName("Harbor Pizza", "Sunrise Donuts"), false);
  assert.equal(sameName("Oyo", "Shadow Cliffs Arroyo Loop"), false);
});

test("a link sent for a city opens there, and a new phone keeps that city", () => {
  assert.equal(shareUrl("https://example.org", "livermore"), "https://example.org/livermore");
  assert.equal(shareUrl("https://example.org/", "eastbay"), "https://example.org/eastbay");
  const store = (saved: Record<string, string>) => {
    const m = new Map(Object.entries(saved));
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
  };
  // A phone that has never used the app takes the area of the page it was opened on.
  const fresh = store({});
  adoptArea("livermore", fresh);
  assert.equal(fresh.m.get("datejar:area"), "livermore");
  // A phone already in use keeps its own, whatever link it opens.
  const inUse: Record<string, string>[] = [{ "datejar:settings": "{}" }, { "datejar:dates": "[]" }, { "datejar:area": "eastbay" }];
  for (const used of inUse) {
    const s = store(used);
    adoptArea("livermore", s);
    assert.notEqual(s.m.get("datejar:area"), "livermore");
  }
  // No storage at all (private browsing, the server): nothing happens.
  assert.doesNotThrow(() => adoptArea("livermore", null));
});

test("every area loads, one is at the front door, and each keeps to its own box", () => {
  const areas = listAreas();
  assert.ok(areas.length >= 1);
  assert.equal(areas.filter((a) => a.default).length, 1);
  assert.equal(areaHref(defaultArea()), "/");
  for (const area of areas) {
    const c = loadCatalog(area.id);
    assert.equal(c.area.id, area.id);
    assert.ok(inBox(area, area.start), `${area.id}: the start point is in the area`);
    // A kind tied to one town's own thing is only offered there.
    for (const k of c.kinds) assert.ok(!k.areas || k.areas.includes(area.id), `${area.id} offers ${k.id}`);
    // The chooser offers the open areas, and always the one on screen.
    assert.ok(c.areas.some((a) => a.id === area.id));
    for (const a of c.areas) assert.equal(a.href, a.id === defaultArea().id ? "/" : `/${a.id}`);
    // Nothing under the bar reaches a phone.
    for (const s of c.spots) if (isFoodPlace(s, c.kinds)) assert.ok(clearsBar(s), `${s.id} is under the bar`);
    if (area.status === "open") assert.deepEqual(readiness(area.id).missing, [], `${area.id} is open and full enough`);
  }
  assert.deepEqual(areaIds(), areas.map((a) => a.id));
  assert.ok(OPEN_BAR.places >= 40);
});

test("half an hour's drive is the default reach for every kind of idea, in every area", () => {
  for (const area of listAreas().filter((a) => a.status === "open")) {
    const c = loadCatalog(area.id);
    const settings = defaultSettings("2026-12-13");
    assert.equal(settings.distance, "easy");
    const env = { now: new Date("2026-12-12T20:00:00Z"), start: area.start, forecast: null, history: [], nevers: [], settings, rng: () => 0.5, pace: area.drive };
    // A full area has three ideas within half an hour, so nothing loosens and nothing is further.
    for (const when of ["tonight", "tomorrow", "weekend"] as const) {
      const pick = runPicker(c, { ...defaultFilters(settings), when }, env);
      assert.deepEqual(pick.notes.filter((n) => /within about/.test(n)), [], `${area.id} ${when}: ${pick.notes.join(" ")}`);
      for (const x of pick.candidates) assert.ok(x.driveMin === null || x.driveMin <= 32, `${area.id} ${when}: ${x.title} is ${x.driveMin} min away`);
    }
  }
});

test("the fact check's bound: 51 entries with none wrong shows under about 6% wrong", () => {
  assert.ok(Math.abs(exactUpper(0, 51) - (1 - Math.pow(0.05, 1 / 51))) < 1e-6);
  assert.ok(exactUpper(0, 51) < GATES.factCheckErrorUpper);
  assert.ok(exactUpper(1, 51) > GATES.factCheckErrorUpper, "one wrong in 51 is not enough to open");
  assert.ok(exactUpper(0, 30) > GATES.factCheckErrorUpper, "30 is too few to say");
  assert.ok(exactUpper(2, 101) < exactUpper(2, 60));
  assert.equal(exactUpper(5, 5), 1);
});

test("a pick by the press counts; a directory listing does not", () => {
  const at = (sourceUrl: string, url = "https://made-up-bistro.example") => ({ url, sourceUrl });
  assert.equal(sourceTier(at("https://www.theinfatuation.com/sf/guides/x"), []), "press");
  assert.equal(sourceTier(at("https://www.smalltownpaper.com/2026/food"), ["smalltownpaper.com"]), "press");
  assert.equal(sourceTier(at("https://www.visittown.com/dining"), []), "directory");
  assert.equal(sourceTier(at("https://townDowntown.org/eat".toLowerCase()), []), "directory");
  assert.equal(sourceTier(at("https://www.cityoftown.ca.gov/parks"), []), "directory");
  assert.equal(sourceTier(at("https://made-up-bistro.example/about"), []), "own site");
  assert.equal(sourceTier(at("https://someblog.example/best"), []), "other");
});

test("the audit finds one place listed twice by name and distance, and nothing else", () => {
  const base = readAreaData("livermore");
  const one = base.spots.find((s) => s.kinds.includes("dinner-out") && typeof s.lat === "number")!;
  const twin = { ...one, id: `${one.id}-again`, file: "made-up.json", lat: one.lat + 0.0005 };
  const far = { ...one, id: `${one.id}-elsewhere`, file: "made-up.json", lat: one.lat + 0.05 };
  const audit = (spots: typeof base.spots) => auditArea({ ...base, spots, today: "2026-12-13" });
  const dupes = (a: ReturnType<typeof audit>) => a.findings.filter((f) => /same place as/.test(f.what));
  assert.equal(dupes(audit(base.spots)).length, 0);
  assert.equal(dupes(audit([...base.spots, twin])).length, 1, "60 m apart with the same name is one place");
  assert.equal(dupes(audit([...base.spots, far])).length, 0, "5 km apart is a branch, not a duplicate");
});
