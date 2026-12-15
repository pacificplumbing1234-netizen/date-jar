// npm test
// Runs the picker against the real catalog at fixed moments. The start point is
// always the public placeholder in downtown Oakland, never a real home.
import assert from "node:assert/strict";
import { test } from "node:test";
import { eventKey, loadCatalog } from "../catalog";
import fs from "node:fs";
import { spotFiles } from "../areas";
import { CUISINE_LABEL } from "../schema";
import {
  agendaDay,
  agendaLine,
  agendaTime,
  cardCautionText,
  cardOpenText,
  checkedText,
  costText,
  isEvening,
  isFree,
  listReasons,
  openText,
  pairLine,
  pairOfferTitle,
  pairPriceText,
  listingLabel,
  planStops,
  planTitle,
  priceText,
  repeatWords,
  stackedCostText,
  stackedTitle,
  trailLine,
  unconfirmedText,
  whenText,
  whereText,
} from "../format";
import { defaultSettings } from "../storage";
import { AGENDA_DAYS, AGENDA_TYPES, agendaCounts, agendaFor, agendaPool, agendaTypeOf, agendaWithin, narrowAgenda, USUAL_REACH, widerReach } from "./agenda";
import { annualRunsOn, buildCandidates, placeLabel, recurringOccursOn, windowsFor, withoutDoubles } from "./candidates";
import { CITY_PACE, estimateDrive, paceFor, PLACEHOLDER_START, regionOf } from "./geo";
import { clockMin, openSpans } from "./hours";
import { buildIcs, calendarStart } from "./links";
import { addSlots, pairingsFor, sameVenue } from "./pair";
import { budgetLimit, defaultFilters, drawSurprise, runPicker, topThree } from "./pick";
import { planSlots } from "./replan";
import type { SavedIdea } from "../jar/doc";
import { savedEnding, savedIsOver, savedViews } from "./saved";
import { addDays, formatClock, holidayOn, pacific, pacificToDate, weekdayOf } from "./time";
import type { DateEntry, Env, Filters } from "./types";
import { forecastUrl, parseForecast, sunFor, windowWeather, type Forecast } from "./weather";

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
  const firstSunday = catalog.recurring.find((r) => r.id === "alameda-point-antiques-faire");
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
    assert.ok(!/check the listing/.test((costText(c) ?? "") + whenText(c, "2026-12-10") + whereText(c)), `${c.id} hedges inside a fact`);
    // A missing price is not hedged anywhere: the card says nothing and the details say "not listed".
    assert.ok(!/price/.test(line ?? ""), `${c.id}: ${line}`);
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
    // A price the listing does not give is not shown at all: no "usually" guessed from the kind of date.
    assert.ok(!onCard || !/price/.test(onCard), `${c.id}: ${onCard}`);
    if (c.cost.activity === null) assert.equal(costText(c), null, `${c.id}: ${costText(c)}`);
    else assert.ok(!/usually/i.test(costText(c) ?? ""), `${c.id}: ${costText(c)}`);
    if (!c.flags.unconfirmed && !c.flags.timeUnknown && !c.flags.showsVary && !c.flags.hoursUnknown && !(c.place?.approximate && !c.mapsQuery)) assert.equal(onCard, null);
    // The details sheet's list of what is not confirmed leaves the price out too.
    assert.ok(!/price/.test(unconfirmedText(c) ?? ""));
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

test("a stacked date only adds a place that is near, open and inside the budget", () => {
  const e = env({ forecast: flatForecast(5) });
  const mid = (r: [number, number]) => (r[0] + r[1]) / 2;
  const runs: Partial<Filters>[] = [
    {},
    { budget: "splurge" },
    { when: "date", date: "2026-12-12", timeOfDay: "morning", budget: "splurge" },
    { when: "date", date: "2026-12-12", timeOfDay: "afternoon", budget: "splurge" },
    { when: "date", date: "2026-12-12", timeOfDay: "afternoon", budget: "splurge", timeAvailable: "2h" },
  ];
  for (const r of runs) {
    const f = filters({ distance: "adventure", ...r });
    const pick = runPicker(catalog, f, e);
    let offered = 0;
    for (const c of pick.candidates) {
      const ps = pairingsFor(c, catalog, e, f);
      if (!c.place || (c.place.approximate && !c.place.near)) assert.equal(ps.length, 0, `${c.id} has no place to be near`);
      if (c.place?.approximate) assert.ok(ps.every((p) => p.gap.mode === "drive" && p.gap.about === true), `${c.id}: known only by neighborhood, so never a walk and always "about"`);
      assert.equal(new Set(ps.map((p) => p.spotId)).size, ps.length, `${c.id} offers a place twice`);
      for (const p of ps) {
        offered++;
        const spot = catalog.spots.find((s) => s.id === p.spotId)!;
        assert.notEqual(p.spotId, c.refId);
        assert.ok(spot.hours, `${p.name} has no known hours`);
        assert.ok(p.gap.mode === "walk" ? p.gap.minutes <= 15 : p.gap.minutes <= 12, `${p.name} is ${p.gap.minutes} min by ${p.gap.mode}`);
        assert.ok(p.at >= p.open.from && p.at + 15 <= p.open.to, `${p.name} is not open at ${p.at}`);
        if (p.order === "after") assert.ok(p.at >= c.suggestedStart, `${p.name} comes after`);
        if (p.role === "meal") assert.ok(!spot.kinds.includes("dessert-crawl"), `${p.name} is not a meal`);
        assert.ok(mid(c.cost.total) + mid(p.cost) <= budgetLimit(f, settings) * 1.25, `${c.title} with ${p.name} is over budget`);
        if (f.timeAvailable === "2h") assert.ok(c.minutes + p.addsMinutes <= 120);
        assert.ok(!/[\u2012-\u2015]/.test(pairLine(p) + pairOfferTitle(p)));
      }
    }
    assert.ok(f.timeAvailable === "2h" || offered > 10, `only ${offered} pairings offered`);
  }

  // A sunset gets dinner after. A picnic gets its food first.
  const any = filters({ distance: "adventure", budget: "splurge" });
  const sunset = runPicker(catalog, any, e).candidates.find((c) => c.kind.id === "sunset-spot" && c.refId === "albany-bulb");
  assert.ok(sunset, "no Albany Bulb sunset tonight");
  const dinner = pairingsFor(sunset, catalog, e, any)[0];
  assert.ok(dinner, "no dinner near the Albany Bulb");
  assert.equal(dinner.order, "after");
  assert.equal(dinner.label, "dinner");
  assert.equal(pairOfferTitle(dinner), "Add dinner after");
  assert.equal(stackedTitle("Albany Bulb", dinner.name, dinner.order), `Albany Bulb, then ${dinner.name}`);
  // A free sunset and a dinner: the total when the dinner's price is known, else what is known and what it leaves out.
  assert.match(stackedCostText(sunset, dinner) ?? "", dinner.costConfirmed ? /^About \$\d+( to \$\d+)? for two, in all$/ : /^Free, not counting dinner$/);
  const ics = buildIcs(sunset, new Date("2026-12-10T18:00:00Z"), dinner);
  assert.ok(ics.replace(/\r\n /g, "").includes(`SUMMARY:Date: Albany Bulb\\, then ${dinner.name}`), "the calendar entry names both stops");

  const sat = filters({ distance: "adventure", budget: "splurge", when: "date", date: "2026-12-12", timeOfDay: "afternoon" });
  const picnic = runPicker(catalog, sat, e).candidates.find((c) => c.kind.id === "picnic" && c.refId === "berkeley-rose-garden");
  assert.ok(picnic, "no picnic at the Rose Garden on Saturday");
  const food = pairingsFor(picnic, catalog, e, sat)[0];
  assert.ok(food, "nowhere to pick up food near the Rose Garden");
  assert.equal(food.role, "pickup");
  assert.equal(food.order, "before");
  assert.ok(food.at < picnic.suggestedStart);
  assert.equal(pairOfferTitle(food), "Pick up food on the way");
  assert.equal(stackedTitle("Berkeley Rose Garden", food.name, food.order), `${food.name}, then Berkeley Rose Garden`);

  // At-home dates and anything marked never get no add-on.
  const home = runPicker(catalog, any, e).candidates.find((c) => c.type === "template");
  if (home) assert.deepEqual(pairingsFor(home, catalog, e, any), []);
  const without = pairingsFor(sunset, catalog, { ...e, nevers: [dinner.spotId] }, any);
  assert.ok(!without.some((p) => p.spotId === dinner.spotId), "a never is never an add-on either");

  // A saved plan reads as both stops.
  const plan = { title: "Albany Bulb", then: { title: dinner.name, label: "dinner", order: "after", where: null, url: null } } as DateEntry;
  assert.equal(planTitle(plan), `Albany Bulb, then ${dinner.name}`);
  assert.equal(planTitle({ title: "Albany Bulb" } as DateEntry), "Albany Bulb");
});

test("a plan already locked in can still be given a second stop, and its stops read one by one", () => {
  const e = env({ now: new Date("2026-12-10T22:00:00Z") }); // Thursday, 2pm Pacific
  const any = filters({ distance: "adventure", budget: "splurge" });
  const sunset = runPicker(catalog, any, e).candidates.find((c) => c.kind.id === "sunset-spot" && c.refId === "albany-bulb");
  assert.ok(sunset, "no Albany Bulb sunset tonight");
  const plan: DateEntry = {
    id: "plan-1",
    date: sunset.date,
    createdAt: "2026-12-10T22:00:00.000Z",
    refType: sunset.type,
    refId: sunset.refId,
    kindId: sunset.kind.id,
    group: sunset.kind.group,
    title: sunset.title,
    where: "Albany",
    startMin: sunset.flags.timeUnknown ? null : sunset.startMin,
    evening: true,
    url: null,
    mapsUrl: null,
    status: "planned",
  };
  // The plan is in the history, which would normally keep its own idea from being offered again.
  const got = planSlots(plan, catalog, { ...e, history: [plan] }, any);
  assert.ok(got, "the idea behind the plan could not be built again");
  assert.equal(got.main.refId, "albany-bulb");
  assert.ok(got.slots.some((s) => s.food && s.options.length > 0), "no food to go with the sunset");
  // Nothing is offered for a day that has passed, or for something still only asked.
  assert.equal(planSlots({ ...plan, date: "2026-12-01" }, catalog, e, any), null);
  assert.equal(planSlots({ ...plan, ask: "waiting" }, catalog, e, any), null);

  // Each stop on its own, in the order they happen, the line under the first idea given by the screen.
  const then = { title: "A made-up kitchen", label: "dinner", order: "after" as const, where: "Albany", url: null, group: "food" as const };
  assert.deepEqual(
    planStops({ ...plan, then }, "Tonight").map((s) => [s.name, s.line]),
    [
      [plan.title, "Tonight"],
      ["A made-up kitchen", "Dinner · Albany"],
    ],
  );
  assert.deepEqual(
    planStops({ ...plan, then: { ...then, order: "before" } }, null).map((s) => s.name),
    ["A made-up kitchen", plan.title],
  );
  assert.equal(planStops(plan, "Tonight").length, 1);
  // Each stop carries the link to its own page: an event has an event page, a place a website.
  const linked = planStops({ ...plan, refType: "event", url: "https://example.com/show", then: { ...then, url: "https://example.com/kitchen" } }, null);
  assert.deepEqual(
    linked.map((s) => [s.urlLabel, s.url]),
    [
      ["Event page", "https://example.com/show"],
      ["Website", "https://example.com/kitchen"],
    ],
  );
  assert.equal(listingLabel("spot"), "Website");
  assert.equal(listingLabel("recurring"), "Event page");
});

test("food and time preferences shape what is offered", () => {
  const wide: Partial<Filters> = { distance: "adventure", budget: "splurge" };
  const base = runPicker(catalog, filters(wide), env());
  const pizza = base.candidates.filter((c) => c.cuisineFamily === "pizza-italian");
  assert.ok(pizza.length > 0, "no pizza offered to begin with");
  assert.ok(base.candidates.filter((c) => c.type !== "spot").every((c) => c.cuisineFamily === null));

  // Food we skip never comes up: not as an idea, not as an add-on.
  const noPizza = { ...settings, foodSkip: ["pizza-italian", "wine-drinks"] };
  const skipEnv = env({ settings: noPizza });
  const skipped = runPicker(catalog, filters(wide), skipEnv);
  assert.ok(!skipped.candidates.some((c) => c.cuisineFamily === "pizza-italian" || c.cuisineFamily === "wine-drinks"));
  assert.ok(!skipped.candidates.some((c) => c.kind.id === "wine-cider-tasting" && c.type === "spot"), "wine tasting rooms are wine");
  for (const c of skipped.candidates) {
    for (const p of pairingsFor(c, catalog, skipEnv, filters(wide))) {
      const fam = catalog.spots.find((s) => s.id === p.spotId)!.cuisineFamily;
      assert.ok(fam !== "pizza-italian" && fam !== "wine-drinks", `${p.name} is food we skip`);
    }
  }

  // Food we love scores higher, says why, and leads the add-ons of its kind.
  const lovesJapanese = { ...settings, foodLove: ["japanese"] };
  const loveEnv = env({ settings: lovesJapanese });
  const loved = runPicker(catalog, filters(wide), loveEnv);
  const before = base.candidates.find((c) => c.refId === "twin-flame-oakland");
  const after = loved.candidates.find((c) => c.refId === "twin-flame-oakland");
  assert.ok(before && after, "Twin Flame is not offered tonight");
  assert.ok(after.score > before.score);
  assert.equal(after.reason, "Food you said you love");
  for (const c of loved.candidates) {
    const ps = pairingsFor(c, catalog, loveEnv, filters(wide));
    const firstLoved = ps.findIndex((p) => catalog.spots.find((s) => s.id === p.spotId)!.cuisineFamily === "japanese");
    if (firstLoved > 0) {
      // Anything ahead of a loved place must be a better kind of add-on (a meal before a treat), never the same kind.
      assert.ok(ps.slice(0, firstLoved).every((p) => p.role !== ps[firstLoved].role || p.order !== ps[firstLoved].order), `${c.title}: a loved place is not first`);
    }
  }

  // A search starts where the two of us usually go out. "Tonight" is always this evening.
  assert.deepEqual([defaultFilters(settings).when, defaultFilters(settings).timeOfDay], ["tonight", "auto"]);
  const weekenders = { ...settings, usualWhen: "weekend" as const, usualTime: "morning" as const };
  assert.deepEqual([defaultFilters(weekenders).when, defaultFilters(weekenders).timeOfDay], ["weekend", "morning"]);
  const mixed = { ...settings, usualWhen: "tonight" as const, usualTime: "morning" as const };
  assert.equal(defaultFilters(mixed).timeOfDay, "auto");
  const mornings = runPicker(catalog, defaultFilters(weekenders), env({ settings: weekenders }));
  assert.ok(mornings.candidates.length > 10);
  assert.ok(mornings.candidates.every((c) => c.date >= "2026-12-12" && c.suggestedStart < 13 * 60), "weekend mornings only");

  // Every East Bay food place whose cuisine names a cooking tradition has a family, so the preference
  // can reach it. One described only by its style (vegan, seasonal, a tasting menu) has none to have.
  // (A neighbor's places are their own area's business.)
  const foodKinds = new Set(catalog.kinds.filter((k) => k.group === "food" && k.id !== "cooking-class").map((k) => k.id));
  const away = new Set(catalog.away);
  const styleOnly = /^(innovative |seasonal |plant-based |modern )*(vegan|vegetarian|seasonal|tasting menu|plant-based)\b/i;
  for (const s of catalog.spots.filter((x) => x.status === "active" && !away.has(x.id) && x.cuisine && !styleOnly.test(x.cuisine) && x.kinds.some((k) => foodKinds.has(k)))) {
    assert.ok(s.cuisineFamily, `${s.id} has a cuisine but no family`);
    assert.ok(CUISINE_LABEL[s.cuisineFamily], `${s.cuisineFamily} has no label`);
  }
  assert.ok(!Object.values(CUISINE_LABEL).some((l) => /[\u2012-\u2015]/.test(l)));
});

test("the hand-added gems show up when they are really on", () => {
  const wide: Partial<Filters> = { distance: "adventure", budget: "splurge" };
  const on = (date: string, timeOfDay: Filters["timeOfDay"]) => runPicker(catalog, filters({ ...wide, when: "date", date, timeOfDay }), env()).candidates;

  // Sunday morning, Dec 13: free lawn bowling lessons, a garden tour, and a guided walk that starts at 8:30.
  const sunday = on("2026-12-13", "morning");
  const bowls = sunday.find((c) => c.refId === "berkeley-lawn-bowling-free-lessons");
  assert.ok(bowls, "no lawn bowling on a Sunday morning");
  assert.equal(whenText(bowls, "2026-12-10"), "Sunday, 10am to 12pm");
  assert.equal(costText(bowls), "Free");
  assert.ok(sunday.some((c) => c.refId === "botanic-garden-sunday-tour"));
  // A hand-added event leaves the catalog once it is over (the daily run prunes the past), so the
  // walk is only checked while it is still listed.
  if (catalog.events.some((e) => e.id === "hand-bpw-2026-12-13")) {
    const walk = sunday.find((c) => c.refId === "hand-bpw-2026-12-13");
    assert.ok(walk, "the Path Wanderers walk is missing on its day");
    assert.equal(walk.kind.id, "guided-walk");
    assert.equal(whenText(walk, "2026-12-10"), "Sunday, 8:30am to 1pm");
    assert.equal(walk.place?.label, "Berkeley Rose Garden", "a venue named for its town does not repeat it");
    assert.equal(costText(walk), "Free");
  }
  // And not on a day they are not on.
  const saturday = on("2026-12-12", "morning");
  assert.ok(!saturday.some((c) => c.refId === "berkeley-lawn-bowling-free-lessons" || c.refId === "hand-bpw-2026-12-13"));
  assert.ok(saturday.some((c) => c.refId === "wayne-roderick-lectures"), "the Saturday garden talk runs in winter");
  assert.ok(!on("2026-12-26", "morning").some((c) => c.refId === "wayne-roderick-lectures"), "no talk on Dec 26");
  assert.ok(!on("2026-12-19", "afternoon").some((c) => c.refId === "botanic-garden-sunday-tour"));
  assert.ok(on("2026-12-19", "afternoon").some((c) => c.refId === "botanic-garden-saturday-tour"));

  // A small music room is an evening idea whose card says the calendar decides.
  const tonight = runPicker(catalog, filters(wide), env()).candidates;
  const rooms = tonight.filter((c) => c.kind.id === "live-music");
  assert.ok(rooms.length >= 5, `only ${rooms.length} music rooms tonight`);
  for (const r of rooms) {
    assert.match(r.note ?? "", /Check the calendar/);
    assert.match(cardCautionText(r) ?? "", /what is on that night/, "the card itself says the calendar decides");
    assert.equal(r.flags.hoursUnknown, false, "a room with shows has a schedule, not opening hours");
  }
  // The board game cafe keeps real hours, and the Little Farm is shut on Mondays.
  const cafe = tonight.find((c) => c.refId === "victory-point-cafe-berkeley");
  assert.ok(cafe?.open, "the game cafe is open on a Thursday night");
  assert.equal(openText(cafe, "2026-12-10"), "Open until 11pm");
  assert.ok(!on("2026-12-14", "afternoon").some((c) => c.refId === "tilden-little-farm"), "closed on Mondays");
  assert.ok(on("2026-12-15", "afternoon").some((c) => c.refId === "tilden-little-farm"));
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

test("a regular night steps aside when the venue's own listing names who is on", () => {
  const regular = agendaPool(catalog, env()).find((c) => c.type === "recurring" && c.startMin !== null && c.url);
  assert.ok(regular);
  const listing = { ...regular, id: "ev-x", refId: "ev-x", type: "event" as const, title: "Scott Foster Combo", startMin: regular.startMin! + 15 };
  const left = (e: typeof listing) => withoutDoubles([regular, e]).map((c) => c.id);
  assert.deepEqual(left(listing), ["ev-x"], "same place, same sort of thing, same time");
  assert.equal(left({ ...listing, startMin: regular.startMin! + 120 }).length, 2, "a later show is another evening");
  assert.equal(left({ ...listing, date: addDays(regular.date, 1) }).length, 2, "another day");
  assert.equal(left({ ...listing, url: "https://example.org/x", place: { ...regular.place!, point: { lat: 0, lng: 0 } } }).length, 2, "another place");
  const otherKind = catalog.kinds.find((k) => k.id === (regular.kind.id === "comedy-show" ? "dance" : "comedy-show"))!;
  assert.equal(left({ ...listing, kind: otherKind }).length, 2, "another sort of thing");
});

test("what's on lists every dated thing once, in order, and nothing else", () => {
  const e = env();
  const today = pacific(e.now).ymd;
  const pool = agendaPool(catalog, e);
  assert.ok(pool.length > 0, "something is on in the next 30 days");
  assert.ok(pool.every((c) => c.type === "event" || c.type === "annual" || c.type === "recurring"), "only things with a date of their own");
  assert.ok(pool.every((c) => c.date >= today && c.date <= addDays(today, AGENDA_DAYS - 1)), "all inside the stretch");
  assert.equal(new Set(pool.map((c) => c.id)).size, pool.length, "every row has an id of its own, two showings on one day included");

  for (const span of [7, 30]) {
    const agenda = agendaFor(pool, today, span);
    const last = addDays(today, span - 1);
    const listed = [...agenda.days.flatMap((d) => d.items), ...agenda.repeats.map((r) => r.next)];
    assert.equal(new Set(listed.map((c) => c.refId)).size, agenda.count, "the count is of different things");
    assert.ok(listed.every((c) => c.date <= last), `nothing past day ${span}`);
    // Days run in order, and so does each day.
    assert.deepEqual(agenda.days.map((d) => d.ymd), [...agenda.days.map((d) => d.ymd)].sort());
    for (const d of agenda.days) {
      assert.ok(d.items.every((c) => c.date === d.ymd));
      const starts = d.items.map((c) => (c.startMin !== null && !c.flags.timeUnknown ? c.startMin : c.suggestedStart));
      assert.deepEqual(starts, [...starts].sort((a, b) => a - b), `${d.ymd} is in time order`);
    }
    // On three days or more: listed once, never also under a day.
    const repeated = new Set(agenda.repeats.map((r) => r.next.refId));
    assert.ok(agenda.days.every((d) => d.items.every((c) => !repeated.has(c.refId))));
    for (const r of agenda.repeats) {
      assert.ok(r.dates.length >= 3);
      assert.equal(r.next.date, r.dates[0], "it shows its next day");
    }
  }

  // A weekly regular sits on its day in the week view, and is said once in the month view.
  const week = agendaFor(pool, today, 7);
  const month = agendaFor(pool, today, 30);
  const bowling = "berkeley-lawn-bowling-free-lessons";
  assert.ok(week.days.some((d) => d.items.some((c) => c.refId === bowling)), "Sunday's lesson is under Sunday");
  const once = month.repeats.find((r) => r.next.refId === bowling);
  assert.ok(once, "and listed once across the month");
  assert.equal(repeatWords(once.dates), "Sundays");
  assert.equal(agendaDay(once.next.date, today), `Sun ${Number(once.next.date.slice(8))}`);
  assert.ok(month.count >= week.count);

  // Never means never, here too.
  const first = pool[0];
  assert.ok(!agendaPool(catalog, env({ nevers: [first.refId] })).some((c) => c.refId === first.refId));

  // The row: a real clock time when the listing gave one, else the part of the day, said as such.
  const timed = pool.find((c) => c.startMin !== null && !c.flags.timeUnknown)!;
  assert.deepEqual(agendaTime(timed), { text: formatClock(timed.startMin!), exact: true });
  const untimed = pool.find((c) => c.flags.timeUnknown);
  if (untimed) assert.equal(agendaTime(untimed).exact, false);
  assert.ok(pool.filter(isFree).every((c) => c.cost.activity !== null), "Free is only said when the listing said it");
  assert.ok(!/min/.test(agendaLine(timed).main) && /^\d+ min$/.test(agendaLine(timed).drive ?? "0 min"));
});

test("what's on can be narrowed to one type, and every kind has a type", () => {
  const e = env();
  const today = pacific(e.now).ymd;
  const month = agendaFor(agendaPool(catalog, e), today, 30);
  const counts = agendaCounts(month);
  assert.equal(counts.all, month.count);

  // Every kind that can carry a date is placed by name, not left to the fallback.
  const named = new Set<string>(AGENDA_TYPES.flatMap((t) => [...t.kinds]));
  const unnamed = catalog.kinds.filter((k) => k.source !== "template" && !named.has(k.id)).map((k) => k.id);
  assert.deepEqual(unnamed, [], "a new kind needs a line in AGENDA_TYPES");
  // And no kind is claimed by two types.
  assert.equal(named.size, AGENDA_TYPES.reduce((n, t) => n + t.kinds.length, 0));

  // The types split the list: each thing is in exactly one.
  assert.equal(AGENDA_TYPES.reduce((n, t) => n + counts[t.id], 0), month.count);

  for (const t of AGENDA_TYPES) {
    const narrowed = narrowAgenda(month, t.id);
    assert.equal(narrowed.count, counts[t.id], `${t.label} shows what its chip counts`);
    const shown = [...narrowed.days.flatMap((d) => d.items), ...narrowed.repeats.map((r) => r.next)];
    assert.ok(shown.every((c) => agendaTypeOf(c.kind) === t.id));
    assert.ok(narrowed.days.every((d) => d.items.length > 0), "no empty days are left behind");
  }
  assert.ok(counts.music > 0 && counts.shows > 0 && counts.outdoors > 0, "the common ones have something in December");

  const free = narrowAgenda(month, "free");
  assert.equal(free.count, counts.free);
  assert.ok([...free.days.flatMap((d) => d.items), ...free.repeats.map((r) => r.next)].every(isFree));
  assert.equal(narrowAgenda(month, "all"), month);
  // A film at the museum is a show, a market is a market, a guided walk is outdoors.
  const kind = (id: string) => catalog.kinds.find((k) => k.id === id)!;
  assert.equal(agendaTypeOf(kind("theater")), "shows");
  assert.equal(agendaTypeOf(kind("farmers-market")), "markets");
  assert.equal(agendaTypeOf(kind("guided-walk")), "outdoors");
  assert.equal(agendaTypeOf({ id: "some-new-kind", group: "culture" }), "shows");
});

test("the weather trusts the Weather Service's blend first and says a day by its high", () => {
  const time = ["2026-12-12T09:00", "2026-12-12T15:00", "2026-12-12T18:00", "2026-12-12T21:00", "2026-12-24T15:00"];
  const f = parseForecast(
    {
      hourly: {
        time,
        // The blend stops before Dec 24, so that hour comes from the longer run.
        temperature_2m_ncep_nbm_conus: [47, 57, 52, 48, null],
        temperature_2m_gfs_seamless: [48, 54, 48, 46, 52],
        precipitation_probability_ncep_nbm_conus: [0, 0, 10, 60, null],
        precipitation_probability_gfs_seamless: [0, 0, 0, 0, 3],
        wind_speed_10m_ncep_nbm_conus: [5, 6, 6, 4, null],
        wind_speed_10m_gfs_seamless: [9, 10, 9, 8, 4],
        cloud_cover_ncep_nbm_conus: [5, 2, 20, 80, null],
        cloud_cover_gfs_seamless: [0, 0, 100, 100, 100],
      },
      daily: { time: ["2026-12-12", "2026-12-24"], sunset_ncep_nbm_conus: ["2026-12-12T16:50", null], sunset_gfs_seamless: ["2026-12-12T16:51", "2026-12-24T16:55"] },
    },
    "test",
    0,
  );
  const day = windowWeather(f, "2026-12-12", 5 * 60, 23 * 60)!;
  assert.equal(day.highF, 57, "a day is known by its high, from the blend");
  assert.equal(day.lowF, 47);
  assert.equal(day.rainPct, 60, "the highest chance in the stretch");
  const evening = windowWeather(f, "2026-12-12", 17 * 60, 23 * 60)!;
  assert.equal(evening.tempF, 52, "an evening is what it is like out that evening");
  assert.equal(evening.cloudPct, 80);
  assert.equal(f.days["2026-12-12"].sunsetMin, 16 * 60 + 50);
  // Past the blend's reach the longer run fills in, rather than leaving the day blank.
  const far = windowWeather(f, "2026-12-24", 5 * 60, 23 * 60)!;
  assert.deepEqual([far.highF, far.rainPct, far.cloudPct], [52, 3, 100]);
  assert.equal(f.days["2026-12-24"].sunsetMin, 16 * 60 + 55);
  // One model, plain names (what the tests' made-up forecast uses) still reads.
  assert.equal(windowWeather(flatForecast(5, 61), "2026-12-12", 600, 900)!.highF, 61);
  assert.match(forecastUrl(PLACEHOLDER_START), /models=ncep_nbm_conus%2Cgfs_seamless/);
  assert.match(forecastUrl(PLACEHOLDER_START), /cloud_cover/);
});

test("a date can be stacked with food or with a second thing to do, and only honestly", () => {
  const e = env({ settings: { ...settings, budget: 150, distance: "adventure" } });
  const f = filters({ when: "weekend", distance: "adventure" });
  const pick = runPicker(catalog, f, e);
  const sunset = sunFor("2026-12-12", null).sunsetMin;
  let withFood = 0;
  let withSecond = 0;
  for (const c of pick.candidates) {
    const slots = addSlots(c, catalog, e, f, pick.candidates);
    assert.equal(new Set(slots.map((s) => s.key)).size, slots.length, "one slot per kind of add-on");
    if (slots.some((s) => s.food)) withFood++;
    if (slots.some((s) => !s.food)) withSecond++;
    for (const slot of slots) {
      assert.ok(slot.options.length > 0, "an empty slot is never offered");
      assert.match(slot.label, slot.food ? /^(Food to take along|[A-Z][a-z ]+ (before|after))$/ : /^Something (before|after)$/);
      for (const p of slot.options) {
        assert.equal(p.role === "activity", !slot.food);
        assert.ok(p.url && p.mapsQuery, "every add-on can be looked up and mapped");
        // Never a promise the app cannot keep: a main stop known only by neighborhood is never "a walk away".
        if (c.place?.approximate) assert.ok(p.gap.mode === "drive" && p.gap.about === true, `${c.title} + ${p.name}`);
        assert.ok(p.gap.mode === "walk" || p.gap.minutes <= 15);
        if (p.role !== "activity") continue;
        const second = pick.candidates.find((x) => x.refId === p.spotId && x.date === c.date && x.kind.name === p.label)!;
        assert.ok(second, "a second stop is one of the ideas that fit");
        assert.notEqual(second.kind.id, c.kind.id, "a change of scene, not two of the same");
        assert.ok(!sameVenue(c, second), `${c.title} and ${second.title} are the same place`);
        assert.ok(!second.flags.timeUnknown && !second.flags.hoursUnknown && !second.flags.showsVary, "both stops have a time to plan around");
        assert.ok(!c.flags.timeUnknown);
        assert.ok(second.kind.group !== "food" && second.kind.id !== "sunrise-spot");
        // Its time really follows the first stop, or really comes before it.
        const start = c.startMin !== null && !c.flags.timeUnknown ? c.startMin : c.suggestedStart;
        if (p.order === "after") assert.ok(p.at >= start, `${p.name} after ${c.title}`);
        else assert.ok(p.at < start, `${p.name} before ${c.title}`);
        if (second.kind.id === "sunset-spot" && second.date === "2026-12-12") assert.ok(p.at <= sunset - 15, "a sunset spot takes in the sunset");
      }
    }
  }
  assert.ok(withFood > 20, `plenty of ideas have food to add (${withFood})`);
  assert.ok(withSecond > 20, `and plenty have a second thing to do (${withSecond})`);

  // Feed events placed in a neighborhood now get an offer. Ones placed only in a whole city do not.
  const events = pick.candidates.filter((c) => c.type === "event");
  // The daily run prunes past events, so this fixed week can run out of neighborhood events; when it
  // still has one that is not itself a meal (a cooking class takes no dinner), it must be stackable.
  const nearby = events.filter((c) => c.place?.near && c.kind.group !== "food");
  if (nearby.length > 0) {
    assert.ok(nearby.some((c) => addSlots(c, catalog, e, f, pick.candidates).length > 0), "an event in a known neighborhood can be stacked");
  }
  for (const c of events.filter((x) => x.place?.approximate && !x.place.near)) {
    assert.deepEqual(addSlots(c, catalog, e, f, pick.candidates), [], `${c.title} is only known to its city`);
  }
  const zone = (id: string) => catalog.places.find((p) => p.id === id);
  assert.ok(zone("oakland")?.wide && !zone("downtown-berkeley")?.wide);

  // The words: a second stop is named by its kind and says its own time.
  const main = pick.candidates.find((c) => addSlots(c, catalog, e, f, pick.candidates).some((s) => !s.food))!;
  const second = addSlots(main, catalog, e, f, pick.candidates).find((s) => !s.food)!.options[0];
  assert.match(pairOfferTitle(second), /^(After|Before): /);
  assert.ok(pairLine(second).startsWith(second.name));
  assert.equal(defaultFilters(settings).stack, "one", "stacking is asked for, never assumed");
});

test("a price is only shown when it is there, and in the fewest honest words", () => {
  // A listing's own ticket price: exact, no "about".
  assert.equal(priceText([50, 50], "listed"), "$50");
  // Tiers close together stay a range. Tiers far apart (members $25, VIP $60) become "from" the low end.
  assert.equal(priceText([24, 30], "listed"), "$24 to $30");
  assert.equal(priceText([50, 120], "listed"), "from $50");
  assert.equal(priceText([0, 40], "listed"), "free to $40");
  // What a place tends to run: always "about", and a wide spread becomes its middle, not "$40 to $100".
  assert.equal(priceText([40, 100], "usual"), "about $70");
  assert.equal(priceText([16, 24], "usual"), "about $16 to $24");
  assert.equal(priceText([60, 60], "usual"), "about $60");
  assert.equal(priceText([120, 260], "usual"), "about $190");
  assert.equal(priceText([0, 30], "usual"), "up to about $30");
  assert.equal(priceText([0, 0], "usual"), "Free");
  assert.equal(priceText([0, 0], "listed"), "Free");

  const pick = runPicker(catalog, filters({ when: "weekend", distance: "adventure", budget: "splurge" }), env());
  for (const c of pick.candidates) {
    const text = costText(c);
    if (c.cost.activity === null) {
      assert.equal(text, null, `${c.title} has no listed price, so none is shown`);
      continue;
    }
    assert.ok(text, c.title);
    // No range wider than half again its low end ever reaches the card.
    const range = /\$(\d+) to \$(\d+)/.exec(text);
    if (range) assert.ok(Number(range[2]) <= Number(range[1]) * 1.5 || Number(range[2]) - Number(range[1]) <= 15, `${c.title}: ${text}`);
    assert.ok(!/[\u2012-\u2015]/.test(text));
  }
  assert.ok(pick.candidates.some((c) => c.cost.activity === null), "some listings give no price");
  assert.ok(pick.candidates.some((c) => /^About \$\d+ for two$/.test(costText(c) ?? "")), "a wide estimate is one figure");

  // Stacked: a total only when both prices are known. Otherwise the one that is known, and what it leaves out.
  const e = env({ settings: { ...settings, budget: 150, distance: "adventure" } });
  const f = filters({ when: "weekend", distance: "adventure" });
  const all = runPicker(catalog, f, e).candidates;
  let both = 0;
  let oneSided = 0;
  for (const c of all) {
    for (const slot of addSlots(c, catalog, e, f, all)) {
      for (const p of slot.options) {
        const text = stackedCostText(c, p);
        const price = pairPriceText(p);
        assert.equal(price === null, !p.costConfirmed, "an option's price is shown only when it is known");
        if (c.cost.activity !== null && p.costConfirmed) {
          both++;
          assert.ok(text === "Free" || /for two, in all$/.test(text ?? ""), `${c.title} + ${p.name}: ${text}`);
        } else if (c.cost.activity !== null) {
          oneSided++;
          assert.match(text ?? "", /, not counting /, `${c.title} + ${p.name}: ${text}`);
        } else if (p.costConfirmed && p.cost[1] > 0) {
          oneSided++;
          assert.match(text ?? "", / for two for /, `${c.title} + ${p.name}: ${text}`);
        } else {
          assert.equal(text, null);
        }
        assert.ok(!/usually/i.test(text ?? ""));
      }
    }
  }
  assert.ok(both > 10 && oneSided > 0, `${both} with both prices, ${oneSided} with one`);
});

// ---- saved for later ---------------------------------------------------------------------

test("a saved idea is leaned toward, and the card says why", () => {
  const plain = runPicker(catalog, filters(), env()).candidates;
  const one = plain.find((c) => !c.timely.lastChance)!;
  const leaned = runPicker(catalog, filters(), env({ saved: [one.refId] })).candidates.find((c) => c.id === one.id)!;
  assert.ok(Math.abs(leaned.score - one.score - 0.7) < 1e-9, "a lean, not a certainty");
  assert.equal(leaned.reason, "You saved this one");
  // A true last day still leads: it is the more useful thing to know.
  const ending = plain.find((c) => c.timely.lastChance && c.timely.lastChanceLabel);
  if (ending) {
    const again = runPicker(catalog, filters(), env({ saved: [ending.refId] })).candidates.find((c) => c.id === ending.id)!;
    assert.equal(again.reason, ending.timely.lastChanceLabel);
  }
});

test("saved for later knows the next day each can be done, and drops what is over", () => {
  const e = env();
  const today = pacific(e.now).ymd;
  const at = "2026-12-10T18:00:00.000Z";
  const spot = runPicker(catalog, filters(), e).candidates.find((c) => c.type === "spot")!;
  const pool = agendaPool(catalog, e);
  const event = pool.find((c) => c.type === "event")!;
  const saved: SavedIdea[] = [
    { refId: spot.refId, refType: "spot", kindId: spot.kind.id, title: spot.title, at },
    { refId: event.refId, refType: "event", kindId: event.kind.id, title: event.title, at, until: event.date },
    { refId: "event-long-gone", refType: "event", kindId: "live-music", title: "A made-up show that is over", at, until: addDays(today, -1) },
    { refId: "spot-not-in-the-catalog", refType: "spot", kindId: "live-music", title: "A made-up place", at },
  ];
  assert.ok(savedIsOver(saved[2], today) && !savedIsOver(saved[1], today) && !savedIsOver(saved[0], today));
  const views = savedViews(catalog, e, saved);
  assert.deepEqual(views.map((v) => v.idea.refId).sort(), [event.refId, spot.refId, "spot-not-in-the-catalog"].sort(), "what is over is left out");
  const of = (id: string) => views.find((v) => v.idea.refId === id)!;
  assert.equal(of(event.refId).next!.date, event.date, "an event has its day");
  assert.ok(of(spot.refId).next!.date >= today);
  assert.equal(of("spot-not-in-the-catalog").next, null, "nothing is guessed for what the catalog does not have");
  assert.equal(views.at(-1)!.next, null, "what has no next day goes last");

  // One line on the home screen, only for something that really is about to end.
  const line = savedEnding(views, today);
  if (line) {
    assert.ok(line.next.timely.lastChance && line.next.timely.lastChanceLabel);
    assert.ok(!/[\u2012-\u2015]/.test(line.next.timely.lastChanceLabel!));
  }
  assert.equal(savedEnding(views.filter((v) => !v.next?.timely.lastChance), today), null);

  // What's on can show just these.
  const month = agendaFor(pool, today, 30);
  const mine = new Set([event.refId]);
  assert.equal(agendaCounts(month, mine).saved, 1);
  const narrowed = narrowAgenda(month, "saved", mine);
  assert.equal(narrowed.count, 1);
  assert.ok([...narrowed.days.flatMap((d) => d.items), ...narrowed.repeats.map((r) => r.next)].every((c) => c.refId === event.refId));
  assert.equal(agendaCounts(month).saved, 0);
});

test("What's on keeps to a reach: half an hour's drive unless it is widened", () => {
  const pool = agendaPool(catalog, env());
  const near = agendaWithin(pool, "30");
  const hour = agendaWithin(pool, "60");
  const all = agendaWithin(pool, "any");
  assert.equal(USUAL_REACH, "30");
  assert.equal(all.length, pool.length);
  assert.ok(near.length > 0 && near.length < all.length, "from downtown Oakland some things are near and some are not");
  // Each reach holds everything the tighter one does.
  const ids = (list: typeof pool) => new Set(list.map((c) => c.id));
  for (const c of near) assert.ok(ids(hour).has(c.id));
  for (const c of hour) assert.ok(ids(all).has(c.id));
  // Estimates are rough, so two minutes over still counts, and nothing further does.
  assert.ok(near.every((c) => c.driveMin !== null && c.driveMin <= 32));
  assert.ok(hour.every((c) => c.driveMin !== null && c.driveMin <= 62));
  // A thing whose place is not known cannot be promised to be near.
  const nowhere = { ...pool[0], id: "made-up", refId: "made-up", driveMin: null };
  assert.equal(agendaWithin([nowhere], "30").length, 0);
  assert.equal(agendaWithin([nowhere], "any").length, 1);
  // "Look further" is only offered when a wider reach would show something more.
  assert.equal(widerReach(near, "30"), null);
  assert.equal(widerReach(pool, "30"), hour.length > near.length ? "60" : "any");
  assert.equal(widerReach(pool, "any"), null);
});

test("the bridge is only added in an area with the bay rule", () => {
  // Whiskeytown and the Petaluma hills fall in the rough "marin" box, which runs north without end.
  const redding = { lat: 40.5738, lng: -122.3853 };
  const whiskeytown = { lat: 40.6265, lng: -122.6692 };
  const pace = paceFor({ drive: { minutesPerKm: 1, plusMinutes: 5 } });
  const there = estimateDrive(redding, whiskeytown, pace);
  assert.equal(there.crossesBay, false);
  assert.equal(there.minutes, Math.round(there.km + 5));
  // Around the bay it still counts: Oakland to San Francisco crosses the water.
  const bay = paceFor({ rules: "bay" });
  assert.equal(estimateDrive(PLACEHOLDER_START, { lat: 37.788, lng: -122.4075 }, bay).crossesBay, true);
  assert.equal(bay.minutesPerKm, CITY_PACE.minutesPerKm);
});

test("the Golden Gate costs a toll but no bridge minutes; the Bay Bridge costs both", () => {
  const unionSquare = { lat: 37.7879, lng: -122.4075 };
  const sausalito = { lat: 37.8591, lng: -122.4853 };
  const pacifica = { lat: 37.6138, lng: -122.4869 };
  const city = paceFor({ rules: "bay", drive: { minutesPerKm: 1.7, plusMinutes: 6 } });
  const gg = estimateDrive(unionSquare, sausalito, city);
  assert.equal(gg.crossesBay, true);
  assert.equal(gg.minutes, Math.round(gg.km * 1.7 + 6));
  const bayBridge = estimateDrive(unionSquare, PLACEHOLDER_START, city);
  assert.equal(bayBridge.crossesBay, true);
  assert.equal(bayBridge.minutes, Math.round(bayBridge.km * 1.7 + 6 + 15));
  // Down the coast is the same side of the water.
  assert.equal(estimateDrive(unionSquare, pacifica, city).crossesBay, false);
  // From the East Bay, Marin is over the water (the Richmond bridge), as before.
  assert.equal(estimateDrive(PLACEHOLDER_START, sausalito, paceFor({ rules: "bay" })).crossesBay, true);
});

test("from the city itself, Include San Francisco never empties the jar", () => {
  const city = loadCatalog("sf");
  const at = { now: THURSDAY_10AM, start: city.area.start, pace: paceFor(city.area) };
  const off = runPicker(city, filters({ when: "weekend", budget: "splurge" }), env({ ...at, settings: { ...settings, includeSf: false } }));
  const inCity = off.candidates.filter((c) => c.place?.region === "sf");
  assert.ok(inCity.length > 0, "the switch emptied San Francisco from San Francisco");
  // No parking charge for a trip that starts in the city.
  assert.ok(inCity.every((c) => c.cost.parking === 0));
});

test("a neighbor's ideas are marked away, and the same show from two areas is listed once", () => {
  const city = loadCatalog("sf");
  const own = new Set(spotFiles("sf").flatMap((f) => (JSON.parse(fs.readFileSync(f, "utf8")) as { id: string }[]).map((s) => s.id)));
  assert.ok(city.away.length > 0, "the East Bay's ideas should reach San Francisco as longer drives");
  assert.ok(city.away.every((id) => !own.has(id)), "an area's own place is never away");
  const show = (title: string, start: string) => ({ title, occurrences: [{ start }] });
  assert.equal(eventKey(show("Jazz at the Ferry Building!", "2026-12-18T03:00:00Z")), eventKey(show("jazz at the ferry building", "2026-12-18T05:30:00Z")));
  assert.notEqual(eventKey(show("Jazz at the Ferry Building", "2026-12-18T03:00:00Z")), eventKey(show("Jazz at the Ferry Building", "2026-12-19T03:00:00Z")));
  assert.equal(new Set(city.events.map(eventKey)).size, city.events.length);
});

test("an area may state its own pace for drive estimates", () => {
  const livermore = { lat: 37.682, lng: -121.768 };
  const pleasanton = { lat: 37.6591, lng: -121.8766 };
  const city = estimateDrive(livermore, pleasanton);
  const valley = estimateDrive(livermore, pleasanton, { minutesPerKm: 0.85, plusMinutes: 7 });
  assert.equal(city.minutes, Math.round(city.km * CITY_PACE.minutesPerKm + CITY_PACE.plusMinutes));
  assert.ok(valley.minutes < city.minutes && valley.minutes >= 12 && valley.minutes <= 20, `a freeway valley is quicker per km (${valley.minutes} min)`);
  // The pace reaches the cards through the picker's env.
  const fast = buildCandidates(catalog, windowsFor(filters(), env()), env({ pace: { minutesPerKm: 0.8, plusMinutes: 5 } }));
  const slow = buildCandidates(catalog, windowsFor(filters(), env()), env());
  const sum = (list: typeof fast) => list.reduce((n, c) => n + (c.driveMin ?? 0), 0);
  assert.ok(sum(fast) < sum(slow));
});

test("a hike says its route in one line, with only what the park states", () => {
  assert.equal(trailLine({ route: "Ridge Loop", miles: 4.5, climbFt: 1200, shape: "loop" }), "Ridge Loop · 4.5 mile loop · 1,200 ft climb");
  assert.equal(trailLine({ route: "Creek Trail to the falls", miles: 3, shape: "out-and-back" }), "Creek Trail to the falls · 3 miles out and back");
  assert.equal(trailLine({ route: "Summit Trail", miles: 6 }), "Summit Trail · 6 miles");
  assert.equal(trailLine({ route: "Lake Loop", shape: "loop" }), "Lake Loop · loop");
  assert.equal(trailLine({ route: "Old Ranch Road" }), "Old Ranch Road");
  assert.equal(trailLine(null), null);
});

test("a good dinner has a kind of its own, and it can be the meal of another date", () => {
  const dinner = catalog.kinds.find((k) => k.id === "dinner-out");
  assert.ok(dinner && dinner.group === "food" && dinner.source === "spots");
  assert.equal(agendaTypeOf(dinner), "food");
});

test("on a holiday a place's usual hours are not promised", () => {
  assert.equal(holidayOn("2026-12-24"), "Christmas Eve");
  assert.equal(holidayOn("2026-11-26"), "Thanksgiving");
  assert.equal(holidayOn("2026-11-19"), null);
  assert.equal(holidayOn("2026-12-23"), null);
  const place = runPicker(catalog, filters({ when: "weekend" }), env()).candidates.find((c) => c.type === "spot" && c.open && !c.flags.hoursUnknown)!;
  assert.ok(place, "a place with known hours");
  assert.match(cardCautionText({ ...place, date: "2026-12-24" }) ?? "", /Not confirmed: hours on Christmas Eve/);
  assert.doesNotMatch(cardCautionText({ ...place, date: "2026-12-23" }) ?? "", /hours on/);
});
