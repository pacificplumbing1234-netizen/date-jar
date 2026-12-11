// npm test
// Runs the picker against the real catalog at fixed moments. The start point is
// always the public placeholder in downtown Oakland, never a real home.
import assert from "node:assert/strict";
import { test } from "node:test";
import { loadCatalog } from "../catalog";
import { cardCautionText, cardOpenText, checkedText, costText, isEvening, listReasons, openText, unconfirmedText, whenText, whereText } from "../format";
import { defaultSettings } from "../storage";
import { annualRunsOn, buildCandidates, placeLabel, recurringOccursOn, windowsFor } from "./candidates";
import { estimateDrive, PLACEHOLDER_START, regionOf } from "./geo";
import { clockMin, openSpans } from "./hours";
import { buildIcs, calendarStart } from "./links";
import { defaultFilters, drawSurprise, runPicker, topThree } from "./pick";
import { addDays, formatClock, pacific, pacificToDate, weekdayOf } from "./time";
import type { DateEntry, Env, Filters } from "./types";
import { parseForecast, type Forecast } from "./weather";

const catalog = loadCatalog();
const THURSDAY_10AM = new Date("2026-12-10T18:00:00Z"); // 10:00 Pacific
const settings = defaultSettings("2026-12-10");

/** A steady random source so runs repeat. */
function seeded(seed = 42): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function env(over: Partial<Env> = {}): Env {
  return { now: THURSDAY_10AM, start: PLACEHOLDER_START, forecast: null, history: [], nevers: [], settings, rng: seeded(), ...over };
}

function filters(over: Partial<Filters> = {}): Filters {
  return { ...defaultFilters(settings), ...over };
}

/** A made-up forecast: same weather every hour for 16 days. */
function flatForecast(rainPct: number, tempF = 58, windMph = 5): Forecast {
  const time: string[] = [];
  const days: string[] = [];
  for (let d = 0; d < 16; d++) {
    const ymd = addDays("2026-12-10", d);
    days.push(ymd);
    for (let h = 0; h < 24; h++) time.push(`${ymd}T${String(h).padStart(2, "0")}:00`);
  }
  return parseForecast(
    {
      hourly: {
        time,
        temperature_2m: time.map(() => tempF),
        precipitation_probability: time.map(() => rainPct),
        wind_speed_10m: time.map(() => windMph),
      },
      daily: { time: days, sunrise: days.map((d) => `${d}T07:15`), sunset: days.map((d) => `${d}T16:52`) },
    },
    "test",
    0,
  );
}

test("pacific time helpers", () => {
  const p = pacific(THURSDAY_10AM);
  assert.equal(p.ymd, "2026-12-10");
  assert.equal(p.minutes, 600);
  assert.equal(p.weekday, 4);
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(formatClock(1012), "4:52pm");
  assert.equal(formatClock(720), "12pm");
  assert.equal(pacificToDate("2026-12-10", 600).toISOString(), THURSDAY_10AM.toISOString());
  // Daylight saving time: 10:00 in July is 17:00 UTC.
  assert.equal(pacificToDate("2026-07-10", 600).toISOString(), "2026-07-10T17:00:00.000Z");
});

test("regions and bridge crossings", () => {
  assert.equal(regionOf(PLACEHOLDER_START), "eastbay");
  assert.equal(regionOf({ lat: 37.788, lng: -122.4075 }), "sf"); // Union Square
  assert.equal(regionOf({ lat: 37.859, lng: -122.485 }), "marin"); // Sausalito
  assert.equal(regionOf({ lat: 37.4419, lng: -122.143 }), "peninsula"); // Palo Alto
  assert.equal(regionOf({ lat: 37.6688, lng: -122.0808 }), "eastbay"); // Hayward
  const toSf = estimateDrive(PLACEHOLDER_START, { lat: 37.788, lng: -122.4075 });
  assert.equal(toSf.crossesBay, true);
  assert.ok(toSf.minutes > 30 && toSf.minutes < 50, `Oakland to Union Square was ${toSf.minutes} min`);
  const toBerkeley = estimateDrive(PLACEHOLDER_START, { lat: 37.8716, lng: -122.2727 });
  assert.equal(toBerkeley.crossesBay, false);
  assert.ok(toBerkeley.minutes < 22);
});

test("recurring and annual rules land on the right days", () => {
  const firstSunday = catalog.recurring.find((r) => r.id === "omca-free-first-sundays");
  assert.ok(firstSunday);
  assert.equal(recurringOccursOn(firstSunday, "2027-01-03"), true);
  assert.equal(recurringOccursOn(firstSunday, "2027-01-10"), false);
  const nightlife = catalog.recurring.find((r) => r.id === "calacademy-nightlife");
  assert.ok(nightlife);
  assert.equal(recurringOccursOn(nightlife, "2026-12-10"), false, "on a break until January");
  assert.equal(recurringOccursOn(nightlife, "2027-01-14"), true);
  const fair = catalog.annual.find((r) => r.id === "telegraph-holiday-street-fair");
  assert.ok(fair);
  assert.equal(annualRunsOn(fair, "2026-12-12"), true);
  assert.equal(annualRunsOn(fair, "2026-12-15"), false);
  assert.equal(annualRunsOn(fair, "2026-12-26"), false);
});

test("tonight means this evening, and nothing in it has already passed", () => {
  const e = env();
  const [w] = windowsFor(filters(), e);
  assert.equal(w.ymd, "2026-12-10");
  assert.ok(w.startMin >= 15 * 60 && w.startMin <= 17 * 60, "evening starts an hour before a winter sunset");
  const all = buildCandidates(catalog, [w], e);
  assert.ok(all.length > 20, `only ${all.length} ideas for tonight`);
  for (const c of all) {
    assert.equal(c.date, "2026-12-10");
    assert.ok(c.suggestedStart >= 600, `${c.id} starts before now`);
    assert.notEqual(c.kind.id, "hike-short", "no hikes after dark");
    assert.notEqual(c.kind.id, "hike-big");
    assert.notEqual(c.kind.id, "brunch");
    assert.notEqual(c.refId, "calacademy-nightlife");
    // Tonight means tonight: nothing that only fits the afternoon before sunset.
    assert.ok(c.part === null || c.part === "evening" || c.part === "night", `${c.id} is a ${c.part} idea`);
  }
});

test("place names never repeat the city", () => {
  assert.equal(placeLabel("Berkeley", "Downtown Berkeley"), "Downtown Berkeley");
  assert.equal(placeLabel("Alameda", "Alameda Point"), "Alameda Point");
  assert.equal(placeLabel("Berkeley", "Northbrae"), "Northbrae, Berkeley");
  assert.equal(placeLabel("Oakland", null), "Oakland");
  const all = buildCandidates(catalog, windowsFor(filters({ when: "weekend" }), env()), env());
  for (const c of all) {
    if (!c.place) continue;
    const [first, second] = c.place.label.split(", ").slice(-2);
    if (second) assert.ok(!first.toLowerCase().includes(second.toLowerCase()), `${c.id}: ${c.place.label}`);
  }
});

test("late at night there is nothing left to do outside tonight", () => {
  const late = env({ now: new Date("2026-12-11T06:45:00Z") }); // 10:45pm Thursday
  assert.equal(windowsFor(filters(), late).length, 0);
  const pick = runPicker(catalog, filters(), late);
  assert.ok(pick.notes.some((n) => n.includes("weekend")), "should say it widened to the weekend");
  assert.ok(pick.candidates.length >= 3);
});

test("default pick: enough ideas, inside distance and budget", () => {
  const pick = runPicker(catalog, filters(), env());
  assert.ok(pick.candidates.length >= 3, `only ${pick.candidates.length} candidates`);
  assert.deepEqual(pick.notes, []);
  for (const c of pick.candidates) {
    if (c.driveMin !== null) assert.ok(c.driveMin <= 32, `${c.id} is ${c.driveMin} min away`);
    const mid = (c.cost.total[0] + c.cost.total[1]) / 2;
    assert.ok(mid <= 60, `${c.id} costs about ${mid}`);
    assert.ok(c.score > 0);
    assert.ok(c.reason === null || c.reason.length > 0);
    assert.notEqual(c.reason, c.kind.blurb, `${c.id} shows the generic kind blurb as its reason`);
    assert.ok(!/[\u2012-\u2015]/.test(c.title + (c.reason ?? "") + (c.summary ?? "") + (c.tips ?? "")), `${c.id} has a dash`);
  }
  const s = drawSurprise(pick.candidates, seeded(7));
  assert.ok(s);
  const three = topThree(pick.candidates, seeded(7));
  assert.equal(three.length, 3);
  assert.equal(new Set(three.map((c) => c.kind.id)).size, 3, "three different kinds");
  assert.equal(new Set(three.map((c) => c.refId)).size, 3);
});

test("surprise spreads across kinds and a reroll changes the kind", () => {
  const pick = runPicker(catalog, filters({ when: "weekend" }), env());
  const rng = seeded(99);
  const kinds = new Set<string>();
  for (let i = 0; i < 300; i++) kinds.add(drawSurprise(pick.candidates, rng)!.kind.id);
  assert.ok(kinds.size >= 12, `only ${kinds.size} kinds came up in 300 draws`);
  const first = drawSurprise(pick.candidates, rng)!;
  const second = drawSurprise(pick.candidates, rng, { refIds: new Set([first.refId]), kindIds: new Set([first.kind.id]) })!;
  assert.notEqual(second.kind.id, first.kind.id);
});

test("rain drops outdoor ideas unless outside was asked for", () => {
  const wet = env({ forecast: flatForecast(80) });
  const either = runPicker(catalog, filters({ when: "weekend" }), wet);
  assert.ok(either.candidates.length >= 3);
  assert.ok(either.candidates.every((c) => c.setting !== "outside"));
  assert.ok(either.notes.some((n) => n.startsWith("Rain is likely")));
  const outside = runPicker(catalog, filters({ when: "weekend", setting: "outside" }), wet);
  assert.ok(outside.candidates.some((c) => c.setting === "outside"));
  assert.equal(outside.warnings.length, 1);
});

test("a dry weekend offers sunsets with an arrival time", () => {
  const dry = env({ forecast: flatForecast(5) });
  const pick = runPicker(catalog, filters({ when: "weekend", vibe: "romantic", setting: "outside" }), dry);
  const sunset = pick.candidates.find((c) => c.kind.id === "sunset-spot");
  assert.ok(sunset, "no sunset spot offered");
  assert.equal(sunset.suggestedStart, 16 * 60 + 22);
  assert.match(sunset.timeNote ?? "", /Get there by 4:22pm\. Sunset is 4:52pm\./);
});

test("free means free, and crossing the bay costs toll and parking", () => {
  const free = runPicker(catalog, filters({ when: "weekend", budget: "free" }), env());
  assert.ok(free.candidates.length >= 3);
  assert.ok(free.candidates.every((c) => c.cost.total[0] === 0));
  const far = runPicker(catalog, filters({ when: "weekend", budget: "splurge", distance: "adventure" }), env());
  const sf = far.candidates.find((c) => c.place?.region === "sf");
  assert.ok(sf, "nothing in San Francisco at all");
  assert.equal(sf.cost.toll, 8.5);
  assert.equal(sf.cost.parking, 20);
  const noSf = runPicker(catalog, filters({ when: "weekend", budget: "splurge", distance: "adventure" }), env({ settings: { ...settings, includeSf: false } }));
  assert.ok(noSf.candidates.every((c) => c.place?.region !== "sf"));
});

test("stacked filters loosen in order and say what changed", () => {
  const tight = filters({ distance: "close", budget: "free", vibe: "active", setting: "inside", timeAvailable: "2h" });
  const pick = runPicker(catalog, tight, env());
  assert.ok(pick.candidates.length > 0, "nothing at all");
  assert.ok(pick.notes.length > 0, "loosened without saying so");
  // Vibe and time available are never loosened.
  assert.ok(pick.candidates.every((c) => c.vibes.includes("active") && c.minutes <= 120));
});

test("never and recently done are hard filters", () => {
  const base = runPicker(catalog, filters({ when: "weekend" }), env());
  const target = base.candidates.find((c) => c.type === "spot")!;
  const without = runPicker(catalog, filters({ when: "weekend" }), env({ nevers: [target.refId, "kind:game-night"] }));
  assert.ok(without.candidates.every((c) => c.refId !== target.refId && c.kind.id !== "game-night"));

  const done: DateEntry = {
    id: "x",
    date: "2026-11-28",
    createdAt: "2026-11-28T00:00:00Z",
    refType: "spot",
    refId: target.refId,
    kindId: target.kind.id,
    group: target.kind.group,
    title: target.title,
    where: null,
    startMin: null,
    url: null,
    mapsUrl: null,
    status: "done",
  };
  const after = runPicker(catalog, filters({ when: "weekend" }), env({ history: [done] }));
  assert.ok(after.candidates.every((c) => c.refId !== target.refId), "done two weeks ago, should be resting");
  const loved = runPicker(catalog, filters({ when: "weekend" }), env({ history: [{ ...done, rating: "again" }] }));
  assert.ok(loved.candidates.some((c) => c.refId === target.refId), "rated Again, should be back");
  // Variety: the same group as the last date scores half.
  const sameGroup = after.candidates.find((c) => c.kind.group === target.kind.group && c.kind.id !== target.kind.id);
  const before = base.candidates.find((c) => c.id === sameGroup?.id);
  if (sameGroup && before) assert.ok(sameGroup.score < before.score);
});

test("calendar file is well formed, and only ever uses a true time", () => {
  const pick = runPicker(catalog, filters({ when: "weekend" }), env({ forecast: flatForecast(5) }));
  for (const c of pick.candidates) {
    const ics = buildIcs(c, THURSDAY_10AM);
    assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
    assert.match(ics, /END:VCALENDAR\r\n$/);
    assert.ok(ics.split("\r\n").every((line) => line.length <= 75));
    const at = calendarStart(c);
    if (at === null) {
      // No start on the listing and no sun time: a day, never a made-up hour.
      assert.match(ics, /DTSTART;VALUE=DATE:\d{8}\r\n/, c.id);
    } else {
      assert.match(ics, /DTSTART:\d{8}T\d{6}Z\r\n/, c.id);
      assert.ok(at === c.startMin || (c.timeNote !== null && c.part === null), `${c.id} uses an invented time`);
    }
  }
  const spot = pick.candidates.find((c) => c.type === "spot" && c.kind.id !== "sunset-spot" && c.part !== null);
  assert.ok(spot);
  assert.equal(calendarStart(spot), null, "a place with no listed time gets a day, not an hour");
  const sunset = pick.candidates.find((c) => c.kind.id === "sunset-spot");
  if (sunset) assert.equal(calendarStart(sunset), sunset.suggestedStart, "a sunset spot keeps its arrive-by time");
});

test("what was not confirmed is said once, quietly", () => {
  const pick = runPicker(catalog, filters({ when: "weekend", budget: "splurge" }), env());
  for (const c of pick.candidates) {
    const line = unconfirmedText(c);
    assert.ok(!/check the listing/.test(costText(c) + whenText(c, "2026-12-10") + whereText(c)), `${c.id} hedges inside a fact`);
    if (c.cost.activity === null) assert.match(line ?? "", /^Not confirmed: .*price/);
    if (line) assert.ok(!/[\u2012-\u2015]/.test(line));
  }
  const listed = pick.candidates.find((c) => c.type === "spot" && c.checked);
  assert.ok(listed);
  assert.match(checkedText(listed, "2026-12-10") ?? "", /^Checked against its official page on [A-Z][a-z]{2} \d{1,2}\.$/);
  assert.ok(pick.candidates.filter((c) => c.type !== "spot").every((c) => checkedText(c, "2026-12-10") === null), "only places get a checked date");
});

test("the card keeps only what could spoil the night, and says what the food is", () => {
  const pick = runPicker(catalog, filters({ distance: "adventure", budget: "splurge" }), env());
  assert.ok(pick.candidates.length > 20);
  for (const c of pick.candidates) {
    const onCard = cardCautionText(c);
    // A price nobody confirmed is said by the cost line ("Usually ..."), not twice.
    assert.ok(!onCard || !/price/.test(onCard), `${c.id}: ${onCard}`);
    if (c.cost.activity === null) assert.match(costText(c), /^Usually/, `${c.id}: ${costText(c)}`);
    if (!c.flags.unconfirmed && !c.flags.timeUnknown && !c.flags.hoursUnknown && !(c.place?.approximate && !c.mapsQuery)) assert.equal(onCard, null);
    // The details sheet still lists everything.
    if (c.cost.activity === null) assert.match(unconfirmedText(c) ?? "", /price/);
  }
  const eats = pick.candidates.filter((c) => c.kind.id === "new-restaurant");
  assert.ok(eats.length > 0, "no restaurants offered");
  assert.ok(eats.some((c) => c.cuisine), "no restaurant says what its food is");
  assert.ok(pick.candidates.filter((c) => c.type !== "spot").every((c) => c.cuisine === null));
});

test("a place with known hours is only offered while it is open", () => {
  const sun = { sunriseMin: 7 * 60 + 15, sunsetMin: 16 * 60 + 52 };
  assert.equal(clockMin("17:30", sun), 17 * 60 + 30);
  assert.equal(clockMin("24:00", sun), 1440);
  assert.equal(clockMin("sunset+60", sun), sun.sunsetMin + 60);
  const spot = (id: string) => catalog.spots.find((s) => s.id === id)!;
  // Thursday 2026-12-10. The bakery shuts at 3pm, the diner is closed for dinner.
  assert.deepEqual(openSpans(spot("braid-bakery-berkeley").hours, "2026-12-10", 4, sun), [[9 * 60, 15 * 60]]);
  assert.deepEqual(openSpans(spot("braid-bakery-berkeley").hours, "2026-12-14", 1, sun), [], "closed on Mondays");
  assert.deepEqual(openSpans(spot("emporium-arcade-bar-sf").hours, "2026-12-10", 4, sun), [[16 * 60, 26 * 60]], "a 2am close runs past midnight");
  assert.deepEqual(openSpans(spot("sather-tower-campanile-berkeley").hours, "2026-12-22", 2, sun), [], "closed for the winter break");
  assert.equal(openSpans(spot("sather-tower-campanile-berkeley").hours, "2027-01-05", 2, sun), null, "after the hours run out they are not known");
  assert.equal(openSpans(null, "2026-12-10", 4, sun), null);

  const runs: Partial<Filters>[] = [
    {},
    { when: "tomorrow", timeOfDay: "morning" },
    { when: "tomorrow", timeOfDay: "afternoon" },
    { when: "tomorrow", timeOfDay: "evening" },
    { when: "weekend", timeOfDay: "morning" },
    { when: "weekend", timeOfDay: "afternoon" },
    { when: "weekend", timeOfDay: "evening" },
    { when: "date", date: "2026-12-22" },
  ];
  let timed = 0;
  for (const r of runs) {
    const pick = runPicker(catalog, filters({ distance: "adventure", budget: "splurge", ...r }), env({ forecast: flatForecast(5) }));
    for (const c of pick.candidates) {
      if (c.type !== "spot") {
        assert.equal(c.open, null);
        assert.equal(c.flags.hoursUnknown, false);
        continue;
      }
      const s = spot(c.refId);
      assert.equal(c.open === null, c.flags.hoursUnknown || Boolean(s.noFixedHours) || !s.hours || c.date > (s.hours.until ?? "9999"), `${c.id}: hours and flag disagree`);
      if (!c.open) continue;
      timed++;
      assert.ok(c.suggestedStart >= c.open.from, `${c.id} starts at ${c.suggestedStart}, before it opens at ${c.open.from}`);
      // A meal needs an hour before closing. A sunset needs the gate open past the sunset itself.
      const stay = c.kind.id === "sunset-spot" ? 45 : Math.min(c.minutes, c.kind.group === "food" ? 60 : 90);
      assert.ok(c.suggestedStart + stay <= c.open.to, `${c.id} starts at ${c.suggestedStart} but closes at ${c.open.to}`);
      if (c.date >= "2026-12-19") assert.notEqual(c.refId, "sather-tower-campanile-berkeley", "the Campanile is closed Dec 19 to Jan 3");
    }
    // The gates at Mount Diablo and Mount Tam close at sunset, so they are not sunset spots.
    assert.ok(!pick.candidates.some((c) => c.kind.id === "sunset-spot" && /^mount-(diablo|tamalpais)/.test(c.refId)));
  }
  assert.ok(timed > 60, `only ${timed} ideas had hours`);

  // Tonight (a Thursday evening): no bakery that shut at 3pm, no brunch place that opens Friday.
  const tonight = buildCandidates(catalog, windowsFor(filters(), env()), env());
  assert.ok(!tonight.some((c) => c.refId === "braid-bakery-berkeley" || c.refId === "chix-oakland" || c.refId === "bookmark-bookstore-oakland"));
  const dinner = tonight.find((c) => c.refId === "divan-berkeley");
  assert.ok(dinner, "Divan serves dinner tonight");
  assert.deepEqual(dinner.open, { from: 17 * 60, to: 20 * 60 + 45 });
  assert.equal(openText(dinner, "2026-12-10"), "Open until 8:45pm");
  assert.equal(cardOpenText(dinner, "2026-12-10"), "Open until 8:45pm");
  assert.equal(openText(dinner, "2026-12-09"), "Open 5pm to 8:45pm");
  // A park open until 10pm is a fact for the sheet, not the card.
  const park = tonight.find((c) => c.refId === "indian-rock-park");
  if (park) assert.equal(cardOpenText(park, "2026-12-10"), null);
  // Unknown hours are said, once, where they could spoil the night.
  const unknown = tonight.find((c) => c.flags.hoursUnknown);
  assert.ok(unknown, "every place has hours?");
  assert.match(cardCautionText(unknown) ?? "", /opening hours/);
});

test("show me 3 never repeats one reason on every card", () => {
  const pick = runPicker(catalog, filters(), env());
  const three = topThree(pick.candidates, seeded(7)).map((c) => ({ ...c, reason: "New to you" }));
  const r = listReasons(three);
  assert.equal(r.shared, "New to you");
  assert.deepEqual(r.each, [null, null, null]);
  const mixed = listReasons([three[0], { ...three[1], reason: "Just added" }, three[2]]);
  assert.equal(mixed.shared, null);
  assert.deepEqual(mixed.each, ["New to you", "Just added", "New to you"]);
});

test("a locked-in plan says Tonight exactly when its card did", () => {
  const dry = env({ forecast: flatForecast(5) });
  // Tonight and this afternoon, so both words come up.
  const tonight = buildCandidates(catalog, windowsFor(filters(), dry), dry);
  const allDay = runPicker(catalog, filters({ when: "date", date: "2026-12-10", timeOfDay: "afternoon" }), dry).candidates;
  const all = [...tonight, ...allDay].filter((c) => c.date === "2026-12-10");
  assert.ok(all.length > 20, `only ${all.length} ideas today`);
  for (const c of all) {
    assert.equal(isEvening(c), whenText(c, "2026-12-10").startsWith("Tonight"), `${c.id}: ${whenText(c, "2026-12-10")}`);
  }
  // A sunset spot is an evening plan whatever the clock says when it is locked in.
  const sunset = all.find((c) => c.kind.id === "sunset-spot");
  if (sunset) assert.equal(isEvening(sunset), true);
});

test("every weekday in the next two weeks has something to do in each part of the day", () => {
  for (let d = 0; d < 14; d++) {
    const date = addDays("2026-12-10", d);
    for (const timeOfDay of ["morning", "afternoon", "evening"] as const) {
      const pick = runPicker(catalog, filters({ when: "date", date, timeOfDay }), env());
      assert.ok(pick.candidates.length >= 3, `${date} (${weekdayOf(date)}) ${timeOfDay}: ${pick.candidates.length}`);
    }
  }
});
