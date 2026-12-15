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
import { SOURCES, servesArea, type Source } from "./sources";
import type { DatedEvent } from "../lib/schema";
import { applyFacts, enrichEvents, findKnown, knownPlaces, missing } from "./enrich";
import { factsFromHtml, pageDates, parsePriceText, parseTimeText, visibleText, type PageFacts } from "./pagefacts";

// Made-up listings are placed among the East Bay zones and venues, the first area the app had.
// As the daily run does, the East Bay's own and its neighbor San Francisco's.
const data = (f: string) => ["eastbay", "sf"].flatMap((a) => JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "areas", a, f), "utf8")));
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
  area: "eastbay",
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
  assert.deepEqual(icsTime(";TZID=UTC", "20261219T130000"), { date: "2026-12-19", minutes: 13 * 60 }, "a site that never set its zone writes its own clock");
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
    // A source's zone is checked against its own area by `npm run validate`.
    if (s.place?.zone && s.area === "eastbay") assert.ok(zones.has(s.place.zone), `${s.id}: ${s.place.zone} is not a zone in places.json`);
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

// ---- an event's own page: what it states -----------------------------------------------

const ld = (data: unknown) => `<html><head><script type="application/ld+json">${JSON.stringify(data)}</script></head><body><h1>An event</h1></body></html>`;
const NOTHING: PageFacts = { times: {}, anyDay: null, price: null, priceNote: null, place: null, status: "on", ticketed: false, limited: false };
const facts = (over: Partial<PageFacts> = {}): PageFacts => ({ ...NOTHING, ...over });

test("a page's structured data gives the time and the price, and nothing is guessed", () => {
  // A full start and end with an offset, and one ticket price.
  const full = factsFromHtml(ld({ "@type": "Event", startDate: "2026-12-12T14:00:00-08:00", endDate: "2026-12-12T15:00:00-08:00", offers: { price: "0.00", priceCurrency: "USD" } }));
  assert.deepEqual(full.times, { "2026-12-12": { startMin: 14 * 60, endMin: 15 * 60 } });
  assert.deepEqual(full.price, { free: true, min: 0, max: 0 });

  // Two ticket prices: a range, not free.
  const range = factsFromHtml(ld({ "@graph": [{ "@type": "Event", startDate: "2026-12-14T18:00:00-08:00", endDate: "2026-12-14T20:00:00-08:00", offers: [{ price: 45, priceCurrency: "USD" }, { price: 55, priceCurrency: "USD" }] }] }));
  assert.deepEqual(range.price, { free: false, min: 45, max: 55 });
  assert.equal(range.times["2026-12-14"].startMin, 18 * 60);

  // A film: the time is there, the offer has no price, so the price stays unknown. But tickets are being sold.
  const film = factsFromHtml(ld({ "@type": "ScreeningEvent", startDate: "2026-12-11T19:30:00-08:00", endDate: "2026-12-11T21:15:00-08:00", offers: { availability: "https://schema.org/InStock" } }));
  assert.equal(film.times["2026-12-11"].endMin, 21 * 60 + 15);
  assert.equal(film.price, null);
  assert.equal(film.ticketed, true);

  // A date with no clock time, or midnight standing in for one, is not a time.
  assert.deepEqual(factsFromHtml(ld({ "@type": "Event", startDate: "2026-12-11" })).times, {});
  assert.deepEqual(factsFromHtml(ld({ "@type": "Event", startDate: "2026-12-11T08:00:00.000Z" })).times, {});
  // No offset: it is already the venue's wall clock, whatever clock this computer keeps.
  assert.equal(factsFromHtml(ld({ "@type": "MusicEvent", startDate: "2026-12-12T20:00:00" })).times["2026-12-12"].startMin, 20 * 60);
  // A late show ends after midnight.
  assert.equal(factsFromHtml(ld({ "@type": "Event", startDate: "2026-12-12T21:00:00-08:00", endDate: "2026-12-13T01:00:00-08:00" })).times["2026-12-12"].endMin, 25 * 60);
  // Prices in another currency, absurd prices and things that are not events are ignored.
  assert.equal(factsFromHtml(ld({ "@type": "Event", startDate: "2026-12-12", offers: { price: 30, priceCurrency: "EUR" } })).price, null);
  assert.equal(factsFromHtml(ld({ "@type": "Event", startDate: "2026-12-12", offers: { price: 99999 } })).price, null);
  assert.deepEqual(factsFromHtml(ld({ "@type": "Organization", startDate: "2026-12-12T20:00:00-08:00", offers: { price: 5 }, location: { name: "Somewhere" } })), NOTHING);
  assert.deepEqual(factsFromHtml("<script type='application/ld+json'>{ not json</script>"), NOTHING);
  assert.deepEqual(factsFromHtml(ld({ "@type": "Event", startDate: "2026-12-12", isAccessibleForFree: true })).price, { free: true, min: 0, max: 0 });
});

test("a page's structured data says where it is and whether it is still on", () => {
  const event = (over: Record<string, unknown>) => factsFromHtml(ld({ "@type": "Event", startDate: "2026-12-12T20:00:00-08:00", ...over }));

  // A venue, a street address in parts, and a precise map point.
  const whole = event({
    location: {
      "@type": "LocalBusiness",
      name: "A Made-Up Room",
      address: { "@type": "PostalAddress", streetAddress: "4444 Telegraph Ave", addressLocality: "Oakland", addressRegion: "CA", postalCode: "94609" },
      geo: { "@type": "GeoCoordinates", latitude: 37.8329508, longitude: -122.2632 },
    },
  });
  assert.deepEqual(whole.place, { venue: "A Made-Up Room", address: "4444 Telegraph Ave, Oakland", city: "Oakland", lat: 37.8329508, lng: -122.2632 });

  // An address written as one line, with the state dropped. No map point: none is made up.
  assert.deepEqual(event({ location: { "@type": "Place", name: "A Park", address: "Dolores St., and 19th St., San Francisco, CA" } }).place, {
    venue: "A Park",
    address: "Dolores St., and 19th St., San Francisco",
    city: null,
    lat: null,
    lng: null,
  });
  // A street line that already ends in the town, state and zip is said once, without the zip.
  assert.equal(
    event({ location: { name: "A Lighthouse", address: { streetAddress: "1951 Embarcadero, Oakland, CA 94606", addressLocality: "Oakland", addressRegion: "CA" } } }).place?.address,
    "1951 Embarcadero, Oakland",
  );
  // A map point rounded to a whole number, or one far outside the Bay Area, is a mistake on the page.
  assert.equal(event({ location: { name: "A Gallery", geo: { latitude: 37, longitude: -122 } } }).place?.lat, null);
  assert.equal(event({ location: { name: "Elsewhere", geo: { latitude: 40.7128, longitude: -74.006 } } }).place?.lat, null);
  // An entity a page left inside its data is turned back into the character.
  assert.equal(event({ location: { name: "Bert &amp; Ernie&#8217;s", address: "El Embarcadero &amp; Lakeshore Ave, Oakland, CA" } }).place?.address, "El Embarcadero & Lakeshore Ave, Oakland");
  // Coordinates given as text are still numbers.
  assert.equal(event({ location: { name: "A Garden", geo: { latitude: "37.9245", longitude: "-122.0313" } } }).place?.lng, -122.0313);
  // An online event has no place to go to, and is not a date.
  const online = event({ location: { "@type": "VirtualLocation", url: "https://example.com/stream" }, eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode" });
  assert.equal(online.place, null);
  assert.equal(online.status, "online");

  assert.equal(event({ eventStatus: "https://schema.org/EventScheduled" }).status, "on");
  assert.equal(event({ eventStatus: "https://schema.org/EventCancelled" }).status, "cancelled");
  assert.equal(event({ eventStatus: "EventPostponed" }).status, "postponed");
  assert.equal(event({ offers: [{ availability: "https://schema.org/SoldOut" }, { availability: "SoldOut" }] }).status, "sold-out");
  // Sold out in one price band only is not sold out.
  const some = event({ offers: [{ availability: "SoldOut" }, { availability: "https://schema.org/LimitedAvailability", price: 40 }] });
  assert.deepEqual([some.status, some.ticketed, some.limited], ["on", true, true]);
});

test("a page's labelled lines give the time and the price in its own words", () => {
  const page = (body: string) => `<html><body><nav>Stay Two Nights, Get Tickets on Us!</nav><div>${body}</div><footer>481 Water Street &#169; 2026</footer></body></html>`;
  const a = factsFromHtml(page("<span>Phone: (510) 555-0100</span> <b>Time:</b> 8:00 PM <b>Price:</b> $25 <a>Get Directions</a>"));
  assert.deepEqual(a.anyDay, { startMin: 20 * 60, endMin: null });
  assert.deepEqual(a.price, { free: false, min: 25, max: 25 });

  const b = factsFromHtml(page("Time: 6:00 PM to 9:00 PM Price: Make a purchase inside the store. Get Directions"));
  assert.deepEqual(b.anyDay, { startMin: 18 * 60, endMin: 21 * 60 });
  assert.equal(b.price, null);
  assert.equal(b.priceNote, "Make a purchase inside the store.");

  const c = factsFromHtml(page("Time: 7:00 PM (Doors open at 6:00 PM) Location: The Arena"));
  assert.deepEqual(c.anyDay, { startMin: 19 * 60, endMin: null }, "the show time, not the doors");
  assert.equal(c.price, null, "no price line, no price: the nav's 'Tickets on Us' is not one");

  assert.deepEqual(factsFromHtml(page("Admission: Free. Donations welcome.")).price, { free: true, min: 0, max: 0 });
  assert.deepEqual(factsFromHtml(page("Cost: $10 to $20 at the door")).price, { free: false, min: 10, max: 20 });
  // Labelled twice: the first that gives a number wins.
  assert.deepEqual(factsFromHtml(page("Time: 6:00 PM to 10:00 PM Price: 21+ event. Tickets: $28 each, $25 for members Get Directions")).price, { free: false, min: 25, max: 28 });
  // A sentence that is not about paying is not kept as a price note.
  assert.equal(factsFromHtml(page("Price: Join us for a day of plants, shopping, creativity, and community. Get Directions")).priceNote, null);
  // Free with a catch: the catch is kept in the page's words, and signing up counts as something to do ahead.
  // The page says it twice: once running on into the venue's name, once cleanly before the next label. Only the clean one is trusted.
  const catchy = factsFromHtml(page("Cost: FREE* *Free with registration A Park | Dolores St., and 19th St. Some more words follow here. Cost: FREE* *Free with registration Categories: Fun"));
  assert.deepEqual(catchy.price, { free: true, min: 0, max: 0 });
  assert.equal(catchy.priceNote, "Free with registration");
  assert.equal(catchy.ticketed, true);
  // A blank cost is blank: the next label's words are not a price.
  assert.equal(factsFromHtml(page("Date: Friday, December 11 Time: 6:30 pm - 8:30 pm Cost: Event Category: Group Rides")).price, null);
  // A price far from the event's own details belongs to something else on the page.
  const sidebar = "Date: December 12 Time: 2:00 pm - 4:00 pm Event Category: Talk " + "Other things on this day, none of them this event. ".repeat(14) + "Admission: $23 Adults";
  assert.equal(factsFromHtml(page(sidebar)).price, null);
  assert.deepEqual(factsFromHtml(page(sidebar)).anyDay, { startMin: 14 * 60, endMin: 16 * 60 });
  // A label followed by something that is not a clock time is not a time.
  assert.equal(factsFromHtml(page("Run Time: 105 minutes")).anyDay, null);
  assert.equal(factsFromHtml(page("Time: TBA")).anyDay, null);
  assert.deepEqual(parseTimeText("9pm to 1am"), { startMin: 21 * 60, endMin: 25 * 60 });
  assert.equal(parsePriceText("call for pricing"), null);
  assert.equal(visibleText("<p>Fish &amp; chips</p><script>var x = 'Time: 9:00 PM';</script>"), "Fish & chips");
});

const feedEvent = (over: Partial<DatedEvent> = {}): DatedEvent => ({
  id: "ev-test",
  kind: "comedy-show",
  title: "A made-up comedy night",
  occurrences: [{ start: "2026-12-11T08:00:00.000Z" }],
  zone: "oakland",
  cost: { free: false },
  rsvpRequired: false,
  setting: "inside",
  vibes: [],
  dateScore: 7,
  summary: "A made-up show.",
  url: "https://example.com/event/comedy",
  source: "visit-oakland",
  firstSeen: "2026-12-11",
  ...over,
});

test("what a page states fills the gaps and changes nothing the feed gave", () => {
  const e = feedEvent();
  assert.deepEqual(missing(e), { time: true, price: true, place: true });
  const got = applyFacts(e, facts({ anyDay: { startMin: 20 * 60, endMin: null }, price: { free: false, min: 25, max: 25 }, ticketed: true }));
  assert.equal(got.event.occurrences[0].start, "2026-12-12T04:00:00.000Z", "8pm Pacific on Dec 11");
  assert.equal(got.event.occurrences[0].end, undefined);
  assert.deepEqual(got.event.cost, { free: false, minPerPerson: 25, maxPerPerson: 25 });
  assert.equal(got.event.rsvpRequired, true, "tickets are sold, so the card says to get them ahead");
  assert.deepEqual([got.time, got.price, got.place, got.off], [true, true, false, null]);

  // A time for the day itself wins over a general one, and an end after midnight lands on the next day.
  const dated = applyFacts(e, facts({ times: { "2026-12-11": { startMin: 21 * 60, endMin: 25 * 60 } }, anyDay: { startMin: 600, endMin: null }, priceNote: "Pay at the door." }));
  assert.deepEqual(dated.event.occurrences[0], { start: "2026-12-12T05:00:00.000Z", end: "2026-12-12T09:00:00.000Z" });
  assert.equal(dated.event.cost.note, "Pay at the door.");
  assert.equal(dated.price, false, "words are kept, but they are not a price");
  assert.equal(applyFacts(e, facts({ limited: true })).event.cost.note, "Few tickets were left when last checked.");

  // The feed's own time, price, venue and note are never overwritten.
  const known = feedEvent({ occurrences: [{ start: "2026-12-12T03:30:00.000Z", end: "2026-12-12T05:15:00.000Z" }], cost: { free: false, minPerPerson: 14, maxPerPerson: 14, note: "Members free." }, venue: "The Feed's Venue", city: "Berkeley", address: "1 Feed St, Berkeley", lat: 37.87, lng: -122.27 });
  const same = applyFacts(known, facts({ times: { "2026-12-11": { startMin: 600, endMin: null } }, price: { free: true, min: 0, max: 0 }, priceNote: "Other words.", place: { venue: "Another Name", address: "2 Page St, Oakland", city: "Oakland", lat: 37.8, lng: -122.2 } }));
  assert.deepEqual(same.event, known);
  assert.deepEqual([same.time, same.price, same.place], [false, false, false]);

  // The page says it is off: that is reported, so the event can be taken off the list.
  assert.equal(applyFacts(e, facts({ status: "cancelled" })).off, "cancelled");
  assert.equal(applyFacts(e, facts({ status: "sold-out" })).off, "sold-out");
});

test("a page's venue, address and map point place an event exactly", () => {
  const places = [
    { id: "oakland", name: "Oakland", aliases: [], lat: 37.8044, lng: -122.2712 },
    { id: "temescal", name: "Temescal", aliases: [], lat: 37.8369, lng: -122.2622 },
    { id: "pleasanton", name: "Pleasanton", aliases: [], lat: 37.6624, lng: -121.8747 },
  ];
  const place = { venue: "A Made-Up Room", address: "4444 Telegraph Ave, Oakland", city: "Oakland", lat: 37.83295, lng: -122.2632 };
  const got = applyFacts(feedEvent(), facts({ place }), places);
  assert.deepEqual(
    { venue: got.event.venue, address: got.event.address, city: got.event.city, lat: got.event.lat, lng: got.event.lng },
    place,
  );
  assert.equal(got.place, true);
  assert.equal(got.event.zone, "temescal", "the real point sharpens Oakland to the neighborhood the venue is in");
  assert.deepEqual(missing(got.event), { time: true, price: true, place: false });

  // The words put it in the wrong town: the point wins, and the nearest known place becomes the zone.
  const wrong = applyFacts(feedEvent({ zone: "pleasanton" }), facts({ place }), places);
  assert.equal(wrong.event.zone, "temescal");
  // An unknown zone gets one the same way. A point with nothing known near it leaves the zone alone.
  assert.equal(applyFacts(feedEvent({ zone: "unknown" }), facts({ place }), places).event.zone, "temescal");
  assert.equal(applyFacts(feedEvent({ zone: "unknown" }), facts({ place: { ...place, lat: 38.4, lng: -122.9 } }), places).event.zone, "unknown");
  // An address with no map point still fills the gap, and still makes the map link exact.
  const street = applyFacts(feedEvent(), facts({ place: { venue: "A Park", address: "19th St, San Francisco", city: null, lat: null, lng: null } }), places);
  assert.deepEqual([street.event.address, street.event.lat, street.place], ["19th St, San Francisco", undefined, true]);
});

test("pages are read politely: robots first, twice at most, never a hand-added one", async () => {
  const asked: string[] = [];
  let body = "<body>Time: 8:00 PM Price: $25 Get Directions</body>";
  const read = async (url: string) => {
    asked.push(url);
    if (url.includes("down")) return { ok: false, status: 503, text: "", error: "HTTP 503" };
    return { ok: true, status: 200, text: body };
  };
  const allowed = async (url: string) => !url.includes("private");
  const opts = { read, allowed, gapMs: 0 };
  const week = "2026-12-19T08:00:00.000Z"; // a Saturday, eight days after the first look
  const events = [
    feedEvent({ id: "a", url: "https://example.com/a", occurrences: [{ start: week }] }),
    feedEvent({ id: "b", url: "https://example.com/private/b", occurrences: [{ start: week }] }),
    feedEvent({ id: "c", url: "https://example.com/down/c", occurrences: [{ start: week }] }),
    feedEvent({ id: "hand-d", url: "https://example.com/d", occurrences: [{ start: week }] }),
    feedEvent({ id: "e", url: "https://example.com/e", occurrences: [{ start: "2026-12-20T04:00:00.000Z" }], cost: { free: true, minPerPerson: 0, maxPerPerson: 0 }, address: "1 Known St, Oakland" }),
  ];
  const first = await enrichEvents(events, {}, new Date("2026-12-11T20:00:00Z"), () => {}, opts);
  assert.deepEqual(asked, ["https://example.com/a", "https://example.com/down/c"], "not the refused page, the hand-added one, or the one missing nothing");
  assert.deepEqual(first.counts, { asked: 2, times: 1, prices: 1, places: 0, matched: 0, again: 0, off: 0, notAllowed: 1, failed: 1, waiting: 0 });
  assert.equal(first.events[0].cost.minPerPerson, 25);
  assert.deepEqual(first.pages.a, { at: "2026-12-11", result: "read", time: true, price: true, place: false, looks: 1 });
  assert.equal(first.pages.b.result, "not-allowed");
  assert.deepEqual(first.events.map((e) => e.id), events.map((e) => e.id), "same events, same order");

  // The next day: the one that was down gets one more try, and nothing else is asked again.
  asked.length = 0;
  const second = await enrichEvents(first.events, first.pages, new Date("2026-12-12T20:00:00Z"), () => {}, opts);
  assert.deepEqual(asked, ["https://example.com/down/c"]);
  asked.length = 0;
  const third = await enrichEvents(second.events, second.pages, new Date("2026-12-13T20:00:00Z"), () => {}, opts);
  assert.deepEqual(asked, [], "two tries, then it is left alone");

  // Two days before the date: one more look at the pages that were read. This time the page says it is cancelled.
  body = `<script type="application/ld+json">${JSON.stringify({ "@type": "Event", startDate: "2026-12-19T20:00:00-08:00", eventStatus: "https://schema.org/EventCancelled" })}</script>`;
  const said: string[] = [];
  const soon = await enrichEvents(third.events, third.pages, new Date("2026-12-17T20:00:00Z"), (m) => said.push(m), opts);
  assert.deepEqual(asked, ["https://example.com/a"], "only the one read before, and not the one that missed nothing the first time");
  assert.deepEqual([soon.counts.again, soon.counts.off], [1, 1]);
  assert.ok(!soon.events.some((e) => e.id === "a"), "a cancelled event is taken off the list");
  assert.ok(!("a" in soon.pages));
  assert.match(said.join(" "), /cancelled: A made-up comedy night/);

  // A second look is the last look.
  body = "<body>Time: 8:00 PM</body>";
  const again = await enrichEvents(third.events.slice(0, 1), third.pages, new Date("2026-12-17T20:00:00Z"), () => {}, opts);
  assert.equal(again.pages.a.looks, 2);
  asked.length = 0;
  await enrichEvents(again.events, again.pages, new Date("2026-12-18T20:00:00Z"), () => {}, opts);
  assert.deepEqual(asked, []);
  // An event read for the first time the day before it happens is not read again that week.
  asked.length = 0;
  const late = await enrichEvents([feedEvent({ id: "f", url: "https://example.com/f", occurrences: [{ start: "2026-12-12T08:00:00.000Z" }] })], {}, new Date("2026-12-11T20:00:00Z"), () => {}, opts);
  await enrichEvents(late.events, late.pages, new Date("2026-12-12T02:00:00Z"), () => {}, opts);
  assert.deepEqual(asked, ["https://example.com/f"]);
});

test("an event at a venue the catalog already has is placed at that venue", async () => {
  const known = knownPlaces(
    [
      { name: "BAMPFA (Berkeley Art Museum and Pacific Film Archive)", address: "2155 Center Street", city: "Berkeley", lat: 37.8707, lng: -122.2663 },
      { name: "UC Botanical Garden at Berkeley", address: "200 Centennial Drive", city: "Berkeley", lat: 37.8752, lng: -122.2386 },
      { name: "Lake Merritt", address: null, city: "Oakland", lat: 37.8044, lng: -122.2562 },
    ],
    [{ id: "the-chapel", name: "The Chapel", aliases: ["Chapel SF"], zone: "sf-mission", lat: 37.7605, lng: -122.4212 }, { id: "nowhere", name: "No Point Hall", aliases: [], zone: "oakland" }],
  );
  assert.equal(findKnown("BAMPFA", known)?.lat, 37.8707, "the short name the venue goes by");
  assert.equal(findKnown("UC Botanical Garden", known)?.lng, -122.2386, "the start of the catalog's fuller name");
  assert.equal(findKnown("the chapel", known)?.lat, 37.7605, "an article and capitals make no difference");
  assert.equal(findKnown("Chapel SF", known)?.lat, 37.7605, "another name it goes by");
  assert.equal(findKnown("BAMPFA, Theater 2", known)?.lat, 37.8707, "a room is found by its building");
  // The names have to agree. A longer name is a different place, and a venue with no point is no help.
  assert.equal(findKnown("Lake Merritt Pergola", known), null);
  assert.equal(findKnown("Berkeley Art Center", known), null);
  assert.equal(findKnown("No Point Hall", known), null);
  assert.equal(findKnown("", known), null);
  assert.equal(findKnown(null, known), null);

  // No page is read for this, hand-added events are included, and a point the page gave is kept.
  const places = [{ id: "downtown-berkeley", name: "Downtown Berkeley", aliases: [], lat: 37.8703, lng: -122.2681 }, { id: "oakland", name: "Oakland", aliases: [], lat: 37.8044, lng: -122.2712 }];
  const never = async () => {
    throw new Error("no page should be asked for");
  };
  const done = { free: true, minPerPerson: 0, maxPerPerson: 0 };
  const timed = [{ start: "2026-12-20T03:30:00.000Z" }];
  const film = feedEvent({ id: "film", venue: "BAMPFA", zone: "oakland", occurrences: timed, cost: done, address: "2155 Center Street, Berkeley" });
  const walk = feedEvent({ id: "hand-walk", venue: "UC Botanical Garden", zone: "downtown-berkeley", occurrences: timed, cost: done });
  const pinned = feedEvent({ id: "pinned", venue: "BAMPFA", occurrences: timed, cost: done, address: "1 Other St, Oakland", lat: 37.81, lng: -122.27 });
  const got = await enrichEvents([film, walk, pinned], {}, new Date("2026-12-11T20:00:00Z"), () => {}, { places, known, read: never, gapMs: 0 });
  assert.equal(got.counts.matched, 2);
  assert.deepEqual([got.events[0].lat, got.events[0].lng, got.events[0].zone], [37.8707, -122.2663, "downtown-berkeley"], "placed at the museum, and its zone corrected from Oakland");
  assert.equal(got.events[0].address, "2155 Center Street, Berkeley", "the address it had is kept");
  assert.equal(got.events[1].address, "200 Centennial Drive, Berkeley", "an address it lacked comes from the catalog");
  assert.deepEqual([got.events[2].lat, got.events[2].address], [37.81, "1 Other St, Oakland"]);

  // A venue one event's page placed is where the other events at that venue are, too.
  const classOne = feedEvent({ id: "c1", venue: "The Made-Up Garden", zone: "oakland", occurrences: timed, cost: done, address: "1552 Garden Road, Walnut Creek", lat: 37.9235, lng: -122.0363 });
  const classTwo = feedEvent({ id: "hand-c2", venue: "Made-Up Garden", zone: "oakland", occurrences: timed, cost: done });
  const shared = await enrichEvents([classOne, classTwo], {}, new Date("2026-12-11T20:00:00Z"), () => {}, { places, known, read: never, gapMs: 0 });
  assert.deepEqual([shared.events[1].lat, shared.events[1].address, shared.counts.matched], [37.9235, "1552 Garden Road, Walnut Creek", 1]);
});

// Two made-up feeds in the shapes library and city calendars use: each item carries its event's
// own day, hours and place in fields beside the usual ones.
const LIBRARY_FEED = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:bc="http://bibliocommons.com/rss/1.0/modules/event/"><channel><title>Events</title>
<item><title><![CDATA[An evening with a made-up author]]></title><description><![CDATA[<p>A reading and a talk.</p>]]></description>
<link>https://example.org/events/aaa111</link>
<bc:start_date>2026-12-18T02:30:00Z</bc:start_date><bc:start_date_local>2026-12-17T18:30</bc:start_date_local>
<bc:end_date_local>2026-12-17T20:00</bc:end_date_local><bc:is_cancelled>false</bc:is_cancelled><bc:is_virtual>false</bc:is_virtual>
<bc:location><bc:id>MKP</bc:id><bc:name>Makeup</bc:name><bc:number>200</bc:number><bc:street>Civic Plaza</bc:street><bc:city>Dublin</bc:city><bc:state>CA</bc:state><bc:location_details>Community Room</bc:location_details></bc:location></item>
<item><title><![CDATA[A cancelled craft night]]></title><description><![CDATA[<p>Off.</p>]]></description><link>https://example.org/events/bbb222</link>
<bc:start_date_local>2026-12-15T18:00</bc:start_date_local><bc:end_date_local>2026-12-15T19:00</bc:end_date_local><bc:is_cancelled>true</bc:is_cancelled><bc:is_virtual>false</bc:is_virtual></item>
<item><title><![CDATA[A talk held online]]></title><description><![CDATA[<p>On a screen.</p>]]></description><link>https://example.org/events/ccc333</link>
<bc:start_date_local>2026-12-14T18:00</bc:start_date_local><bc:end_date_local>2026-12-14T19:00</bc:end_date_local><bc:is_cancelled>false</bc:is_cancelled><bc:is_virtual>true</bc:is_virtual></item>
<item><title><![CDATA[Film night]]></title><description><![CDATA[<p>A classic.</p>]]></description><link>https://example.org/events/ddd444</link>
<bc:start_date_local>2026-12-14T19:00</bc:start_date_local><bc:end_date_local>2026-12-14T21:15</bc:end_date_local><bc:is_cancelled>false</bc:is_cancelled><bc:is_virtual>false</bc:is_virtual>
<bc:location><bc:name>Makeup</bc:name><bc:number>200</bc:number><bc:street>Civic Plaza</bc:street><bc:city>Dublin</bc:city><bc:state>CA</bc:state></bc:location></item>
</channel></rss>`;

const CITY_FEED = `<?xml version="1.0"?>
<rss version="2.0" xmlns:calendarEvent="https://example.org/m/calendar"><channel><title>Calendar</title><link>https://example.org/m/calendar</link>
<item><title>Dive-in movie night</title><link>https://example.org/m/calendar/event/detail/8058</link><pubDate>Tue, 01 Dec 2026 09:10:42 -0800</pubDate>
<description>&lt;strong&gt;Event date:&lt;/strong&gt; December 18, 2026 &lt;br&gt;&lt;strong&gt;Event Time: &lt;/strong&gt;06:30 PM - 09:30 PM&lt;br&gt;&lt;strong&gt;Location:&lt;/strong&gt; &lt;br&gt;4201 Central Parkway &lt;br&gt;Dublin, CA 94568</description>
<calendarEvent:EventDates> December 18, 2026 </calendarEvent:EventDates><calendarEvent:EventTimes>06:30 PM - 09:30 PM</calendarEvent:EventTimes><calendarEvent:Location>4201 Central Parkway Dublin, CA 94568</calendarEvent:Location></item>
<item><title>A meeting with no end time</title><link>https://example.org/m/calendar/event/detail/7887</link><pubDate>Thu, 10 Dec 2026 15:28:59 -0800</pubDate>
<description>&lt;strong&gt;Event date:&lt;/strong&gt; December 15, 2026 &lt;br&gt;&lt;strong&gt;Event Time: &lt;/strong&gt;07:00 PM - 11:59 PM&lt;br&gt;&lt;strong&gt;Location:&lt;/strong&gt; &lt;br&gt;100 Civic Plaza&lt;br&gt;Dublin, CA 94568</description>
<calendarEvent:EventDates> December 15, 2026 </calendarEvent:EventDates><calendarEvent:EventTimes>07:00 PM - 11:59 PM</calendarEvent:EventTimes></item>
<item><title>A post with no event fields</title><link>https://example.org/news/1</link><pubDate>Thu, 10 Dec 2026 15:28:59 -0800</pubDate><description>News.</description></item>
</channel></rss>`;

test("a feed with event fields of its own gives the day, the hours and the place", async () => {
  const fields: Source = { ...calendarSource, id: "test-fields", format: "rss", dates: "fields" };
  const library = await parseFeed(LIBRARY_FEED, fields);
  // Cancelled and online-only items are left out, and the soonest comes first.
  assert.deepEqual(library.map((i) => i.title), ["Film night", "An evening with a made-up author"]);
  assert.deepEqual(library[1].event, { date: "2026-12-17", startMin: 18 * 60 + 30, endMin: 20 * 60, location: "Makeup Library, 200 Civic Plaza, Dublin, CA" });
  assert.equal(addressCity(library[1].event!.location!), "Dublin");

  const city = await parseFeed(CITY_FEED, fields);
  assert.deepEqual(city.map((i) => i.title), ["A meeting with no end time", "Dive-in movie night"]);
  assert.deepEqual(city[1].event, { date: "2026-12-18", startMin: 18 * 60 + 30, endMin: 21 * 60 + 30, location: "4201 Central Parkway, Dublin, CA" });
  // "11:59 PM" is how these calendars write "no end given".
  assert.equal(city[0].event!.endMin, null);
  assert.equal(addressCity(city[1].event!.location!), "Dublin");
  // The same feed read the ordinary way carries no event at all.
  assert.ok((await parseFeed(CITY_FEED, { ...fields, dates: "title" })).every((i) => !i.event));
});

test("an event's own page gives its days, from structured data or a labelled line, and nothing else", () => {
  const ld = (o: object) => `<html><head><script type="application/ld+json">${JSON.stringify(o)}</script></head><body><p>A show.</p></body></html>`;
  assert.deepEqual(pageDates(ld({ "@type": "Event", name: "A Concert", startDate: "2026-12-18T19:30:00-08:00", endDate: "2026-12-18T21:30:00-08:00" })), [{ date: "2026-12-18", startMin: 19 * 60 + 30, endMin: 21 * 60 + 30 }]);
  // Unpadded dates, as one fairgrounds site writes them.
  assert.deepEqual(pageDates(ld({ "@type": "Event", startDate: "2027-12-5T08:00-8:00" })), [{ date: "2027-12-05", startMin: 8 * 60, endMin: null }]);
  // A winter offset on a summer date: the clock as written is what the venue means.
  assert.deepEqual(pageDates(ld({ "@type": "Event", startDate: "2027-9-5T08:00-8:00" })), [{ date: "2027-09-05", startMin: 8 * 60, endMin: null }]);
  assert.deepEqual(pageDates(ld({ "@type": "Event", startDate: "2027-09-05T08:00:00-07:00" })), [{ date: "2027-09-05", startMin: 8 * 60, endMin: null }]);
  // A date at midnight is a day with no time.
  assert.deepEqual(pageDates(ld({ "@type": "Event", startDate: "2027-01-09T00:00:00" })), [{ date: "2027-01-09", startMin: null, endMin: null }]);
  // A plainly labelled line, as a theater's page states it.
  assert.deepEqual(pageDates("<html><body><h1>A Holiday Tour</h1><p>Showtimes December 16, 2026 - December 16, 2026 Wed Dec 16 7:30pm</p></body></html>"), [{ date: "2026-12-16", startMin: 19 * 60 + 30, endMin: null }]);
  assert.deepEqual(pageDates("<html><body><p>Date: Saturday, January 9, 2027</p><p>Time: 2 PM</p></body></html>").map((d) => d.date), ["2027-01-09"]);
  // A date mentioned in passing is not the event's date.
  assert.deepEqual(pageDates("<html><body><p>Founded on March 3, 1998, the theater seats 500.</p></body></html>"), []);
  assert.deepEqual(pageDates("<html><body><p>No dates here.</p></body></html>"), []);
});

test("a feed can serve a second area, which reads its listings for itself", () => {
  assert.equal(servesArea({ area: "eastbay" }, "eastbay"), true);
  assert.equal(servesArea({ area: "eastbay" }, "sf"), false);
  assert.equal(servesArea({ area: "eastbay", alsoFor: ["sf"] }, "sf"), true);
  const funcheap = SOURCES.find((s) => s.id === "funcheap");
  assert.ok(funcheap && servesArea(funcheap, "sf"), "Funcheap covers the whole bay and should serve San Francisco");
});
