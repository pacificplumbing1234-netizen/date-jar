# Research brief: {{SLICE_TITLE}}, {{AREA}}

You are filling one slice of the catalog of a small, non-commercial date-night picker for couples (a phone web app). It draws one real local idea for two adults: a place to eat, a hike, a view, a show, something on a calendar. The area is **{{AREA}}** ({{COVERS}}). Its center, for distances, is {{SQUARE}}. Today is {{TODAY}}.

Quality matters more than count. A wrong fact sends two people to a closed door, and a dull pick wastes their one night out this week. Every entry you write will be checked again, fact by fact, by an independent pass that has not seen your work, and the area is not opened until that check shows fewer than one fact in twelve wrong.

Repository root (your working directory for commands): `{{REPO}}`

Write only the file your assignment names, plus your list of what you left out (below). Do not edit any other file in the repository, do not run git, and do not run `npm run geocode`, `npm run validate`, the pipeline or a build: other researchers are writing other files at the same time. Scratch files go in `{{SCRATCH}}`.

**Write as you go.** Keep your entries in a small build script in your scratch folder and rewrite the output file after every five or so entries, so that nothing is lost if you are stopped. (A researcher in the last city hit a usage limit near the end; its work survived only because of this.)

## How to work

1. **Find candidates first, from editorial sources.** Start from the area's own index pages (visitor bureau, downtown associations, the wine or parks agency), then independent editorial picks: the local newspaper, the regional magazine, the Michelin Guide, Eater, The Infatuation, Atlas Obscura. A place named by two independent editorial sources is a strong pick. A place found only on its own site needs a reason to be here (a park agency's own trail, a newspaper-reported new opening, an obvious standout), and you say the reason in your report.
2. **Then read each candidate's own official page** for the facts. Facts never come from the editorial source, only from the place.
3. **Then decide.** Keep places two adults would choose for a night out or a good day together: independent, with character, a view, a story, a real experience. Leave out what is merely fine.
4. **Record what you leave out**, and why (below).

## Hard rules

1. **Facts from the place's own official page only.** Every entry needs `url`: the place's or organizer's own page, which you opened and read today. Hours, prices, addresses, trail lengths, dates: only what that official page (or the official trail map or menu it links) states. Never from memory, never from a third party, never guessed. If the official source does not state something, leave the field out or set it to `null`. An entry whose official page you could not open is not written.
2. **The address comes from the place's own page.** If its own site gives no street address, leave it out and record it as `no-address`.
3. **Never open Google Maps, Google Search result pages, Yelp, Tripadvisor, OpenTable, Facebook or Instagram** to read ratings, reviews or facts. Review scores are never written anywhere. A web search tool may suggest candidates; the facts still come from the official page.
4. **robots.txt and blocks.** If a site refuses you (403, 429, a bot wall, a robots.txt disallow), do not work around it and do not retry more than once. Record it as `refused`. A few requests per site, spaced out. A robots.txt group for `Claude-User` (Anthropic's agent for pages a person asks Claude to read) applies to you, because that is what you are, even when a script you run sends another User-Agent; the repository's `allowedByRobots` reads only the app's own name, so check that group yourself. Groups that name only Anthropic's training and older crawlers (ClaudeBot, anthropic-ai, Claude-Web) do not refuse you. In December 2026 the San Francisco Chronicle, SFGate, Eater, Sonoma Magazine, the Press Democrat, Berkeleyside and the Chico News & Review refused Claude-User (a site can start refusing: 165 entries had to be given another source on 2026-12-15, so check the `sourceUrl` of older entries too when an area is worked on again); The Infatuation, the SF Standard, the Michelin Guide, Time Out, 7x7, Mission Local and SFist allowed it (a researcher in San Francisco caught the gap). A `sourceUrl` is always a page you opened and that allowed you.
5. **No em dashes or en dashes anywhere** in what you write. Use commas, periods, "to", or parentheses.
6. **Nothing private, nothing invented.** No made-up places. No chains (more than three locations under one name, reaching beyond the area). A local business with several rooms in its own area is not a chain (Fall River Brewing in Redding has four, all in Shasta County): write its main room, and a second only where it is in another town.
7. **When a site disagrees with itself** (two sets of hours, two addresses): prefer the page dedicated to it (a "Hours" or "Visit" page over a footer); if that does not settle it, use the more restrictive hours and write `"note": "The site shows two schedules; ..."` inside `hours`. The audit lists these for a person. Two addresses that cannot be settled: leave the place out as `unverifiable`.
8. **An opening date** (`opened`) only when the place itself or a newspaper states it. A blog or a realtor's post is not enough.
9. **Holiday closures and special hours.** When the page lists days it is closed or keeps other hours in the next two months (Christmas, New Year, a winter break, an early close on December 24), write the closures in `hours.closed` and the early closes in `hours.note`. The first independent check found four of five mistakes here.
10. **Targets are floors, not caps.** If you find more good places than the target, keep them all. Never cut a good place to hit a number.
11. **A site that answers but shows no text to a plain fetch** (built with Square, Wix or similar: the text is drawn by scripts) is not a reason to leave a place out. Read it in a browser if you have one (decline optional cookies), or put it in your report as worth a person checking by hand. A site that refuses a script (403, 429, a bot check) is a refusal under rule 4 even when a browser would show it: never use a browser to get past it. In Petaluma a Michelin Bib Gourmand restaurant and a bakery the regional magazine picked were nearly lost this way.
12. **A parked or for-sale domain** (it redirects to an unrelated site or a domain seller) usually means the place has closed. Leave it out as `no-official-site` unless a newspaper in the last year shows it open, and say so in your report.
11. Our own words in `tips`, `view`, `summary`: plain, specific, useful to two people on a date, and short. No sales language, no exclamation marks.

## Who owns what (so two researchers never write the same thing)

- A place with **walk-in hours** (a restaurant, a winery, a park, a museum open most days) is a **place**, in a spots file.
- Something that happens **only on set days** (a farmers market, a monthly open house, a winery's Friday music night, a seasonal ice rink) belongs to the **calendar** researcher, in `recurring.json` or `annual.json`, even when it happens at a place that is also listed.
- A **theater or music venue** is a place (with `noFixedHours: true`); its shows come from its feed or the calendar.

## What you leave out

Write one line per candidate you weighed and did not write to `{{SCRATCH}}/dropped.json` (a JSON array; other researchers write their own, and all of them are merged into the area's `dropped.json` afterwards). Skip names already listed under "Already in the catalog, or already left out":

```json
{ "name": "Example Bistro", "city": "Livermore", "reason": "closed", "note": "Its own site says it closed in October.", "checked": "{{TODAY}}" }
```

`reason` is one of: `closed`, `no-official-site`, `refused`, `stale` (site not updated in a year or more), `no-address`, `chain`, `not-for-a-date`, `duplicate`, `unverifiable`. `note` is optional, in our words. This ledger stops the next researcher from spending time on the same dead ends, and says how hard the list was picked.

## The spot shape (one object per place, in a JSON array)

```json
{
  "id": "la-note-berkeley",
  "kinds": ["brunch"],
  "name": "La Note",
  "city": "Berkeley",
  "neighborhood": "Shattuck Ave",
  "address": "2377 Shattuck Ave",
  "geocodeQuery": "2377 Shattuck Ave, Berkeley, California",
  "cuisine": "Provencal French",
  "cuisineFamily": "french",
  "costForTwo": null,
  "setting": "either",
  "vibes": ["cozy", "romantic"],
  "minutes": 75,
  "bestTime": "morning",
  "bookingNeeded": false,
  "tips": null,
  "url": "https://www.lanoterestaurant.com",
  "sourceUrl": "https://dothebay.com/p/brunch",
  "lastVerified": "{{TODAY}}",
  "status": "active",
  "hours": { "week": [[["08:00","15:00"]],[["08:00","14:00"]],[["08:00","14:00"]],[["08:00","14:00"]],[["08:00","14:00"]],[["08:00","14:00"]],[["08:00","15:00"]]] }
}
```

Field by field:

- `id`: lowercase words joined by hyphens, unique, ending with the town when the name could exist elsewhere (`sabio-on-main-pleasanton`, `brushy-peak-loop`). Letters, digits, hyphens only.
- `kinds`: one or more kind ids from the list below. Required.
- `name`: as the place writes it. For a hike, name the park and the route: "Brushy Peak Loop (Brushy Peak Regional Preserve)".
- `city`: the town in the mailing address ({{TOWNS}}).
- `neighborhood`: optional ("Downtown", a named district).
- `address`: street address as the official page gives it, without city or zip. For a trailhead: the staging area's name and road.
- `geocodeQuery`: a search string OpenStreetMap is likely to find: "2377 Shattuck Ave, Berkeley, California". For a rural winery or trailhead prefer the number and road with the county: "4590 Tesla Road, Alameda County, California" is found where "4590 Tesla Road, Livermore" often is not. If the official page prints GPS coordinates, add `"lat"` and `"lng"` (numbers, 5 decimals) and still give a geocodeQuery. Never take coordinates from anywhere but the official page.
- `cuisine`: food and drink places only: the place's own short wording ("Wood-fired Italian", "Estate Rhone-style wines", "Sour and farmhouse ales"). `cuisineFamily`: exactly one of `african`, `american`, `bakery-dessert`, `chinese`, `european` (British, German and other European), `french`, `himalayan`, `indian`, `japanese`, `korean`, `lao-thai`, `mediterranean` (Turkish, Greek, Levantine, Spanish, Portuguese), `mexican-latin` (Mexican, Central and South American, Caribbean), `pizza-italian`, `seafood`, `southeast-asian` (Burmese, Cambodian, Filipino, Malaysian), `tea`, `vietnamese`, `wine-drinks`. Leave it out only when the cuisine is a style rather than a tradition (vegan, seasonal, a tasting menu) or truly spans several. Breweries, wineries, distilleries, cocktail bars: `wine-drinks`.
- `costForTwo`: `[low, high]` in dollars for two people, only when the official page or its posted menu gives prices you can add up honestly (two mains, or two tasting flights, or two tickets, or a parking fee). `"free"` when it costs nothing. `null` when the page gives no prices. Never guess.
- `setting`: `"inside"`, `"outside"` or `"either"`.
- `vibes`: one to three of `cozy`, `active`, `adventurous`, `romantic`, `social`, `chill`.
- `minutes`: how long two people would stay (a dinner 90, a tasting 75, a short hike by its length at about 2.5 mph plus stops).
- `bestTime`: optional, one of `sunrise`, `morning`, `sunset`, `night`.
- `seasons`: optional array from `winter`, `spring`, `summer`, `fall`, only when it truly is seasonal (a waterfall that runs in winter and spring, a trail that is dangerously hot in summer: then leave summer out).
- `closedDays`: optional weekdays it is closed (0 = Sunday), only from the official page.
- `hours`: opening hours from the official page only. `week` is seven entries, **Sunday first**, each a list of `[open, close]` spans in 24-hour "HH:MM" ("24:00" for a midnight close; a close after midnight is written as its clock time, e.g. `["17:00","01:00"]`); an empty list `[]` is a closed day. A park open sunrise to sunset: `["sunrise","sunset"]`; offsets like `"sunset+30"` are allowed. Optional inside hours: `"note"` (a caveat in our words), `"until"` ("YYYY-MM-DD", the last day seasonal hours hold), `"closed"` (list of `{"from","to"}` dates), `"source"` (the page the hours were read from, if not `url`). If the page does not give hours, leave `hours` out entirely: "not known" is an honest answer.
- `noFixedHours`: `true` when there are no walk-in hours at all (by reservation only, by class, by event).
- `bookingNeeded`: `true` when the page says reservations or tickets are required.
- `opened`: only for a restaurant that opened in the last 12 months and whose opening date an official or news source states: "YYYY-MM" or "YYYY-MM-DD". Such a place also gets the kind `new-restaurant`.
- `tips`: one line, **15 words at most**, the single most useful thing for two people going ("Ask for the patio at sunset; the oak-lined lawn faces the vineyard."). Only things the official source supports. Or `null`.
- `trail` (hikes): `{ "route": "Brushy Peak Loop", "miles": 4.5, "climbFt": 700, "shape": "loop", "source": "https://the-trail-map-or-guidebook.pdf" }` (`source` only when the numbers are not on `url`). `route` names the trail or trails as the park's map does. `miles` is the whole outing. `shape` is `loop`, `out-and-back` or `one-way`. Give `miles`, `climbFt` and `shape` only when the park's own page or trail map states them; leave out what it does not state.
- `view` (viewpoints and summits): what is seen, in our words, **12 words at most** ("Mount Diablo, the whole valley floor and the Altamont windmills").
- `url`: the official page you read. `sourceUrl`: where you learned of it. `lastVerified`: "{{TODAY}}". `status`: "active".

Do not include: ratings, review counts, phone numbers, photos, `lat`/`lng` you did not read off the official page, or any field not listed here.

## Kinds you may use

Food and drink:
- `dinner-out`: a good restaurant for a proper dinner (most restaurants)
- `new-restaurant`: opened in the last 12 months (with `opened`)
- `brunch`: known for breakfast or brunch
- `cheap-eats-crawl`: casual, inexpensive, counter-service food worth a detour (taqueria, noodle shop, deli)
- `dessert-crawl`: bakery, ice cream, chocolate, pastry
- `takeout-park-picnic`: great takeout with a park close by (say which park in `tips`)
- `cooking-class`: hands-on classes for the public
- `wine-cider-tasting`: a tasting room: winery, cidery, brewery taproom, distillery

Outdoors:
- `hike-short` (under two hours), `hike-big` (half a day), `sunset-spot`, `sunrise-spot`, `picnic`, `shoreline-walk` (a flat walk by water: a lake or creek counts), `botanical-garden`, `bike-ride`, `paddle` (boat, kayak or pedal boat rental)

Culture and play:
- `theater` (plays, musicals, or a classic movie house), `live-music` (ticketed), `live-music-free` (no cover), `comedy-show`, `bookstore-cafe`, `game-cafe`, `dance` (drop-in class or social dance), `climbing-gym`, `roller-skating` (roller or ice, public sessions), `bowling-arcade`, `tourists-at-home` (the thing visitors do: a museum, a historic site, a tour), `steam-train-carousel` (a small old-fashioned ride)

A place can carry two or three kinds when it truly serves each (a summit that is both `hike-big` and `sunset-spot`; a winery with a restaurant is `wine-cider-tasting` and `dinner-out`).

## Already in the catalog, or already left out (do not add)

{{KEEP_OUT}}

## Checking your file

When your file is written, from the repository root run:

```
npm run data:check -- data/areas/{{AREA_ID}}/{{FILE}}
```

Fix everything it reports and run it again until it says `ok`. It checks the shape, the dash rule and the word limits. It does not check your facts: you do, and then the independent check does.

## Your assignment

{{ASSIGNMENT}}

## What to send back (short)

- How many entries you wrote, by kind and by town.
- The ten you are least sure of, and why.
- How many you left out, by reason (they are in dropped.json).
- Anything the app should know (a venue that moved, a street closed, a new opening worth a second look).

No narration of your steps.
