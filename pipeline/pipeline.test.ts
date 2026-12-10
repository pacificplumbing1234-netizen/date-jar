// npm test
// The code-first parts of the events pipeline, checked against real Funcheap
// titles seen on 2026-12-10.
import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import fs from "node:fs";
import path from "node:path";
import { PlaceSchema, VenueSchema } from "../lib/schema";
import { locate } from "./locate";
import { parseListingTitle, parsePrice, titleKey } from "./parse-title";

const data = (f: string) => JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", f), "utf8"));
const places = z.array(PlaceSchema).parse(data("places.json"));
const venues = z.array(VenueSchema).parse(data("venues.json"));

test("date, title and price come out of a listing title", () => {
  const a = parseListingTitle("12/11/26: Walnut Creek on Ice (‘Til Jan. 18, 2027) - $23.95");
  assert.equal(a.date, "2026-12-11");
  assert.equal(a.title, "Walnut Creek on Ice");
  assert.deepEqual(a.price, { free: false, minPerPerson: 23.95, maxPerPerson: 23.95, note: null });
  assert.deepEqual(a.hints, ["'Til Jan. 18, 2027"]);

  const b = parseListingTitle("12/21/26: Union Square’s “Winter Walk” 2026: European-Style Holiday Market (Dec. 8-27) - FREE");
  assert.equal(b.date, "2026-12-21");
  assert.equal(b.title, "Union Square's \"Winter Walk\" 2026: European-Style Holiday Market");
  assert.equal(b.price?.free, true);

  const c = parseListingTitle("4/4/27: $2 Off: San Francisco Spring Chocolate Salon and Festival (2027) - $19.89");
  assert.equal(c.date, "2027-04-04");
  assert.equal(c.title, "San Francisco Spring Chocolate Salon and Festival");

  const d = parseListingTitle("12/12/26: Jensen Huang Look Alike Contest (SF) - FREE");
  assert.deepEqual(d.hints, ["SF"]);
  assert.equal(d.title, "Jensen Huang Look Alike Contest");
});

test("a title without a readable date has none", () => {
  assert.equal(parseListingTitle("Best holiday lights in the Bay Area").date, null);
  assert.equal(parseListingTitle("2/30/27: Not a real day - FREE").date, null);
  assert.equal(parseListingTitle("13/1/27: Not a real month - FREE").date, null);
});

test("prices", () => {
  assert.deepEqual(parsePrice("$10-$20"), { free: false, minPerPerson: 10, maxPerPerson: 20, note: null });
  assert.deepEqual(parsePrice("$15+"), { free: false, minPerPerson: 15, maxPerPerson: null, note: null });
  assert.deepEqual(parsePrice("FREE with RSVP"), { free: true, minPerPerson: 0, maxPerPerson: 0, note: "with RSVP" });
  assert.equal(parsePrice("Oakland"), null);
  // A hyphen inside the name is not a price.
  assert.equal(parseListingTitle("12/12/26: Sing-Along Messiah - Berkeley").price, null);
});

test("the same event on two dates shares a key", () => {
  const a = parseListingTitle("12/12/26: Union Square’s “Winter Walk” 2026: European-Style Holiday Market (Dec. 8-27) - FREE");
  const b = parseListingTitle("12/26/26: Union Square's \"Winter Walk\" 2026: European-Style Holiday Market (Dec. 8-27) - FREE");
  assert.equal(titleKey(a.title), titleKey(b.title));
  assert.ok(` ${titleKey(a.title)} `.includes(` ${titleKey("winter walk")} `));
});

test("zones come from venues, then categories and brackets, never a geocode", () => {
  assert.equal(locate(["Fairs & Festivals | Downtown San Francisco", "Dec. 8-27", "Winter Walk"], venues, places).zone, "sf-union-square");
  assert.equal(locate(["Fun & Games", "SF", "Jensen Huang Look Alike Contest"], venues, places).zone, "san-francisco");
  assert.equal(locate(["Live Music", "", "Bluegrass night at Freight & Salvage"], venues, places).how, "venue");
  assert.equal(locate(["Comedy", "Oakland", "Stand-up showcase"], venues, places).zone, "oakland");
  assert.equal(locate(["Comedy", "", "Stand-up showcase"], venues, places).zone, "unknown");
  // "Richmond District" is in San Francisco, not the East Bay city.
  assert.equal(locate(["Outdoors | Richmond District", "", "Sunset walk"], venues, places).zone, "sf-richmond-district");
});
