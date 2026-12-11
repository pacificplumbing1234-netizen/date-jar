// npm test
// The code-first parts of the events pipeline, checked against real Funcheap
// titles seen on 2026-12-10.
import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import fs from "node:fs";
import path from "node:path";
import { PlaceSchema, VenueSchema } from "../lib/schema";
import { icsTime, parseIcs, parseIcsEvents } from "./ics";
import { addressCity, locate, locateListing } from "./locate";
import { parseFeed } from "./normalize";
import { parseListingTitle, parsePrice, titleKey } from "./parse-title";
import { parseRobots, robotsAllow } from "./robots";
import { SOURCES, type Source } from "./sources";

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

// ---- calendar exports, robots.txt and feeds that date their own items ---------

const CAL = [
  "BEGIN:VCALENDAR",
  "BEGIN:VEVENT",
  "DTSTART;TZID=America/Los_Angeles:20261212T130000",
  "DTEND;TZID=America/Los_Angeles:20261212T170000",
  "SUMMARY:Artist Reception\\, with music",
  "DESCRIPTION:Come meet the artists.\\nFree and open to all\; no RSVP. This line is long enough that a real file would fold it",
  "  onto a second line like this.",
  "URL:https://example.org/event/reception/?utm_source=ical",
  "LOCATION:FM Gallery\\, 483 25th Street\\, Oakland\\, CA",
  "CATEGORIES:Opening Reception,Art Walk",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "DTSTART:20261213T033000Z",
  "DTEND:20261213T051500Z",
  "SUMMARY:To Be or Not to Be",
  "URL:https://example.org/event/film",
  "LOCATION:BAMPFA",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "DTSTART;VALUE=DATE:20261214",
  "DTEND;VALUE=DATE:20261215",
  "SUMMARY:Exhibit | Prints",
  "URL:https://example.org/event/exhibit",
  "CATEGORIES:Ongoing Exhibitions",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "DTSTART;TZID=America/New_York:20261215T190000",
  "SUMMARY:Somewhere else entirely",
  "URL:https://example.org/event/ny",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "DTSTART;TZID=America/Los_Angeles:20261101T190000",
  "SUMMARY:Already over",
  "URL:https://example.org/event/past",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "DTSTART;TZID=America/Los_Angeles:20270301T190000",
  "SUMMARY:Too far ahead",
  "URL:https://example.org/event/far",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

const calendarSource: Source = {
  id: "test-cal",
  name: "Test calendar",
  url: "https://example.org/events/?ical=1",
  homepage: "https://example.org/events/",
  use: "events",
  originality: 3,
  enabled: true,
  format: "ics",
  dates: "event",
};

test("a calendar export gives each event its own date, time and place", () => {
  assert.deepEqual(icsTime(";TZID=America/Los_Angeles", "20261212T130000"), { date: "2026-12-12", minutes: 13 * 60 });
  // 03:30 UTC on the 13th is 7:30pm Pacific on the 12th.
  assert.deepEqual(icsTime("", "20261213T033000Z"), { date: "2026-12-12", minutes: 19 * 60 + 30 });
  assert.deepEqual(icsTime(";VALUE=DATE", "20261214"), { date: "2026-12-14", minutes: null });
  assert.equal(icsTime(";TZID=America/New_York", "20261215T190000"), null, "a zone we cannot place is skipped, not guessed");

  const all = parseIcsEvents(CAL);
  assert.equal(all.length, 5, "the New York entry is dropped");
  assert.equal(all[0].summary, "Artist Reception, with music");
  assert.match(all[0].description, /no RSVP\. This line is long enough that a real file would fold it onto a second line/);
  assert.equal(all[0].location, "FM Gallery, 483 25th Street, Oakland, CA");

  const items = parseIcs(CAL, calendarSource, "2026-12-11");
  assert.deepEqual(items.map((i) => i.title), ["Artist Reception, with music", "To Be or Not to Be", "Exhibit | Prints"], "past and far-off entries are left out");
  assert.deepEqual(items[0].event, { date: "2026-12-12", startMin: 13 * 60, endMin: 17 * 60, location: "FM Gallery, 483 25th Street, Oakland, CA" });
  assert.equal(items[0].url, "https://example.org/event/reception/", "tracking parameters are stripped");
  assert.deepEqual(items[1].event, { date: "2026-12-12", startMin: 19 * 60 + 30, endMin: 21 * 60 + 15, location: "BAMPFA" });
  assert.deepEqual(items[2].event, { date: "2026-12-14", startMin: null, endMin: null, location: null });
  assert.equal(new Set(items.map((i) => i.id)).size, items.length);

  // Category filters, and the cap.
  assert.deepEqual(parseIcs(CAL, { ...calendarSource, drop: ["ongoing exhibitions"] }, "2026-12-11").map((i) => i.title), ["Artist Reception, with music", "To Be or Not to Be"]);
  assert.deepEqual(parseIcs(CAL, { ...calendarSource, keep: ["Art Walk"] }, "2026-12-11").map((i) => i.title), ["Artist Reception, with music"]);
  assert.equal(parseIcs(CAL, { ...calendarSource, maxItems: 1 }, "2026-12-11").length, 1);
  assert.equal(parseIcs(CAL, { ...calendarSource, lookaheadDays: 1 }, "2026-12-11").length, 2);
});

test("a feed that dates each item with the day it is on", async () => {
  const xml = `<?xml version="1.0"?><rss version="2.0"><channel><title>Events</title>
    <item><title>Community Yoga</title><link>https://example.org/event/yoga/1/</link><pubDate>Fri, 11 Dec 2026 23:59:59 -0800</pubDate><description>Starting 05/31/2024</description></item>
    <item><title>Night Market</title><link>https://example.org/event/market/2/</link><pubDate>Sat, 12 Dec 2026 23:59:59 -0800</pubDate></item>
    <item><title>No date at all</title><link>https://example.org/event/none/3/</link></item>
  </channel></rss>`;
  const source: Source = { ...calendarSource, id: "test-rss", format: "rss", dates: "pubdate" };
  const items = await parseFeed(xml, source);
  assert.deepEqual(items.map((i) => [i.title, i.event?.date]).sort(), [["Community Yoga", "2026-12-11"], ["Night Market", "2026-12-12"]]);
  // The same listing on another day is another item, so a run that lasts a week is seen each day.
  const again = await parseFeed(xml.replace("Fri, 11 Dec", "Sun, 13 Dec"), source);
  assert.notEqual(again.find((i) => i.title === "Community Yoga")!.id, items.find((i) => i.title === "Community Yoga")!.id);
  // A Funcheap-style source is untouched: no event block, the date stays in the title.
  const plain = await parseFeed(xml, { ...source, dates: "title" });
  assert.ok(plain.every((i) => i.event === undefined));
});

test("robots.txt is honored, and the group that names us wins", () => {
  const txt = ["User-agent: *", "Disallow: /private/", "Disallow: /tag/*/feed/", "Allow: /private/feed.xml", "", "User-agent: datejar", "Disallow: /events/"].join("\n");
  const groups = parseRobots(txt);
  assert.equal(robotsAllow(groups, "https://x.org/events/?ical=1", "datejar"), false);
  assert.equal(robotsAllow(groups, "https://x.org/private/thing", "datejar"), true, "our own group replaces the * group");
  assert.equal(robotsAllow(groups, "https://x.org/private/thing", "otherbot"), false);
  assert.equal(robotsAllow(groups, "https://x.org/private/feed.xml", "otherbot"), true, "the longest rule wins");
  assert.equal(robotsAllow(groups, "https://x.org/tag/nosh-openings/feed/", "otherbot"), false);
  assert.equal(robotsAllow(groups, "https://x.org/feed/", "otherbot"), true);
  assert.equal(robotsAllow(parseRobots(""), "https://x.org/anything"), true, "no rules means allowed");
  assert.equal(robotsAllow(parseRobots("User-agent: *\nDisallow:"), "https://x.org/anything"), true, "an empty Disallow allows everything");
});

test("every source is well formed", () => {
  const zones = new Set(places.map((p) => p.id));
  const ids = new Set<string>();
  for (const s of SOURCES) {
    assert.ok(!ids.has(s.id), `${s.id} is listed twice`);
    ids.add(s.id);
    assert.match(s.url, /^https:\/\//, `${s.id} must be fetched over https`);
    if (s.place?.zone) assert.ok(zones.has(s.place.zone), `${s.id}: ${s.place.zone} is not a zone in places.json`);
    if (s.format === "ics") assert.equal(s.dates, "event", `${s.id}: a calendar dates its own events`);
    assert.ok(!/[\u2012-\u2015]/.test(`${s.name}${s.notes ?? ""}`), `${s.id} has a dash`);
  }
});

test("an address settles the city, and a one-place source knows where it is", () => {
  assert.equal(addressCity("Civic Center Plaza, Civic Center Plaza, Richmond, CA, 94804, United States"), "Richmond");
  assert.equal(addressCity("101 Zellerbach Hall, Berkeley, CA 94720"), "Berkeley");
  assert.equal(addressCity("Wu Performance Hall"), null);

  // "Civic Center Plaza" in Richmond is not San Francisco's Civic Center.
  const market = "Civic Center Plaza, Civic Center Plaza, Richmond, CA, 94804, United States";
  assert.equal(locate([market], venues, places).zone, "sf-civic-center", "the plain lookup is fooled by the name");
  assert.equal(locateListing([market], market, undefined, venues, places).zone, "richmond");
  // A neighborhood inside the address's city is more exact than the city, so it stays.
  const pergola = "Lake Merritt Pergola, El Embarcadero & Lakeshore Ave, Oakland, CA, 94610";
  assert.equal(locateListing([pergola], pergola, undefined, venues, places).zone, "lake-merritt");
  const ship = "SS Red Oak Victory, 1337 Canal Boulevard, Point Richmond, CA, 94804";
  assert.equal(locateListing([ship], ship, { city: "Richmond", zone: "point-richmond" }, venues, places).zone, "point-richmond");

  // A one-place source: text that only gets as far as its city, or nowhere, lands on the source's own zone.
  const campus = { city: "Berkeley", zone: "uc-berkeley" };
  assert.equal(locateListing(["Hertz Concert Hall | Berkeley"], "Hertz Concert Hall", campus, venues, places).zone, "uc-berkeley");
  assert.equal(locateListing(["Wu Performance Hall"], "Wu Performance Hall", campus, venues, places).zone, "uc-berkeley");
  assert.equal(locateListing(["somewhere with no name we know"], null, undefined, venues, places).zone, "unknown");
  // A ride that starts in another town is not pulled back to the source's home.
  const ride = "Hayward City Hall Plaza, 777 B St., Hayward, CA, 94541";
  assert.equal(locateListing([ride], ride, { city: "Oakland", zone: "oakland" }, venues, places).zone, "hayward");
});
