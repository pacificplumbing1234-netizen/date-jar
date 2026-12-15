# Opening a new area

How Date Jar is taken to another town (Blake, 2026-12-13: "imagine I make one for Livermore for my mom, or Chico for my friends"). It is one app and one site. A town is a folder of data and a link, never a copy of the code.

Read CLAUDE.md first. Every house rule there holds in every area: facts from the official page only, official feeds only, robots.txt before every fetch, nothing private in the repo, no em or en dashes.

## The process at a glance

Blake, 2026-12-13: "build a repeatable system to maximize quality" of places, sources and events in every city. Each stage has one tool and ends at a gate. The lessons of each city go back into the briefs (`docs/briefs/`), so the next one starts better.

| Stage | What happens | Tool | Gate |
| --- | --- | --- | --- |
| 1. Frame | Folder, square, box, drive pace, zones, the area's own press | `area:new`, `geocode` | the 30 minute reach takes in the towns locals call close |
| 2. Brief | One brief per slice: food split by towns, tasting rooms, outdoors, things to do, calendar | `area:briefs` | every brief lists what is already in or left out |
| 3. Research | Researchers in parallel, one file each, candidates from directories and press, facts from official pages only, every drop recorded (merged with `area:briefs -- <id> --merge-drops`) | `data:check` | each file says ok |
| 4. Place | Map points, the overlaps between files | `geocode`, `validate` | no place unplaced or outside the box |
| 5. Measure | Every official page opened; the audit; an independent fact check of a random sample | `links:check`, `area:audit`, `area:factcheck` | every audit gate passes |
| 6. Open | Look at it on a phone, open it, hand it over as a link | Settings, "Send Date Jar" | every other gate passes, a fact-check round run and fixed |
| 7. Keep fresh | Links monthly, a fresh fact check each quarter, every place read again within a year, new places within 90 days | `upkeep.yml`, `area:factcheck` | gates still pass |

What the research behind this found (2026-12-13), in short:

- **Independent picks over directories.** The visitor bureau, the downtown association and the wine association list their members; they are where to find candidates, not a sign that a place is good. The signal is independent press and guides with published standards (anonymous visits, no paid inclusion: Michelin, The Infatuation, Time Out), and, once the key exists, the rating bar. Each area lists its own papers in `press` (area.json). Livermore's first pass found 42 of its 127 places to eat and drink through the press and 77 only through directories: that is the next thing to raise.
- **Measure accuracy, do not assume it.** Published checks of AI search tools found a quarter to over a half of their cited claims unsupported. So every area gets a second, independent pass over a random sample: 51 entries with none wrong shows, with 95% confidence, that under about 6% are wrong. A wrong entry means fixing it, looking for the same mistake across the list, and checking a fresh round.
- **Facts go stale on a clock.** About one restaurant in six closes in its first year, and seven to nine in a hundred businesses close every year after. Hours change faster than anything else. Hence a link check every month, a fresh sample every quarter, every place read again within a year, and new openings within 90 days.
- **Duplicates by name and distance.** Two entries are one place when the names agree and the points are within 150 m; a name alone confuses "Grand Lake Theater" with "Grand Lake Kitchen".
- **Couples value novelty.** Doing something new together does more for a couple than the familiar, which is why the jar leans away from what you did recently, and why a town needs breadth of kinds, not just depth of restaurants.

## What an area is

`data/areas/<id>/` holds everything about one area:

| File | What it is |
| --- | --- |
| `area.json` | Its name, the towns it covers, a public square that stands in for home, the box every place must lie in, `status` (`draft` or `open`), and anything local the app needs to say (`AreaSchema` in `lib/schema.ts`) |
| `spots/*.json` | Evergreen places, each read from its own official page |
| `recurring.json`, `annual.json` | Hand-made rules for things on a calendar |
| `places.json` | Zones: the town, its neighborhoods, the towns around it. A feed event is placed in one |
| `venues.json` | Well-known venues, so a listing that names one is placed exactly |
| `sources.json` | Its event feeds |
| `events.json`, `report/` | Written by the daily run. Never by hand, except events whose id starts with `hand-` |

Shared by every area: `data/kinds.json` (the kinds of date), `data/hidden.json`, and the pipeline's own files (`inbox/`, `seen.json`, `pages.json`, `geocache.json`, `feeds-health.json`).

The site builds one page per area at `/<id>` (the default area is also the front door, `/`). A draft has its page too, so it can be looked at on a phone before anyone is sent it. It is only offered in Settings once it is open.

Ids (spots, rules, zones, venues, feeds, events) are unique across all areas: a saved date names a place by id alone. Start a new area's ids with the town when a name could repeat (`chico-farmers-market`, `downtown-chico`).

## The bar for opening

`npm run area:check -- <id>` prints it. `npm run validate` refuses `"status": "open"` until every line is met (`OPEN_BAR` in `lib/readiness.ts`):

- 40 places, across 15 kinds of date
- 10 places to eat or drink that clear the rating bar
- 8 places outdoors
- 6 repeating or seasonal events
- 3 event feeds switched on
- 8 zones

These are floors, picked so a couple going out once a week does not see the jar repeat within a couple of months. The East Bay opened with about 120 places. A kind with no place in a town is simply never drawn there; no town has every kind.

Past the floors, what a full area looks like (Blake, 2026-12-13; `AIM` in `lib/readiness.ts`, printed by `area:check`):

- **100 places to eat and drink**, where the town has that many good ones. A small town may not: say so instead of padding the list.
- **18 hikes**, each a named route from a named trailhead, and **8 views**, each saying what is seen. Hikes and views get the deepest research of anything in an area (step 4).

## The recipe

Work on a branch. Each step ends with `npm run validate`.

### 1. Make the folder

```
npm run area:new -- chico --name "Chico" --covers "Chico, Paradise and Oroville" --wide "Butte County" --square "City Plaza, Chico, California" --label "downtown Chico" --reach 60
```

- `--square` is a public place (a plaza, a town hall). It stands in for home until someone sets theirs, so it must never be a private address. It is looked up once on OpenStreetMap; check the answer it prints.
- `--label` is how the app says it: "Home not set, using downtown Chico".
- `--wide` is what to call the whole region when a listing names no town.
- `--reach` draws the area's box that many km around the square. Every place must lie inside it, and a typed home address is only looked for inside it. About an hour's drive is right: 60 for a valley town, less where water or mountains cut the drive short.

Then open `area.json` and set anything else that is local:

- `neighbors`: areas whose places, calendar and events are also offered here, as longer drives. A neighbor's ideas weigh less in a draw (`AWAY_WEIGHT` in `lib/picker/pick.ts`, 0.3 of an own idea's score), so they stay the exception (measured December 2026 with `.cache/sim/draws.ts`-style runs: at "up to an hour" the East Bay drew San Francisco about a third of the time, against 58% unweighted; at the usual half hour, never), and a draft neighbor is left out until it is opened. Name each other both ways where people really cross between two areas (the East Bay and San Francisco, December 2026). The same show listed by both areas' feeds is shown once, this area's copy first (same title, same day: `eventKey` in `lib/catalog.ts`). Each daily run places listings among its own zones and venues and its neighbors'. When a new area takes over places another area held (San Francisco took the East Bay's 17 places in the city and Marin, with its calendar, venues and zones), move them with their ids unchanged, because a saved date names a place by id.
- `transit`: the local rail by name, if places are tagged easy by it.
- `foodBar`: only to ask for fewer reviews in a small town (see "The food bar").
- `rules`: leave it out. The only value is `"bay"`, for San Francisco Bay's bridges and tolls (an area near enough to drive over them sets it too, as Livermore does). Over the water between the east side and the west, a trip costs the toll and 15 minutes; over the Golden Gate (the city or the Peninsula to Marin) it costs the toll, and the straight line already covers the drive. "Include San Francisco" is only offered where the area's square is outside the city.
- `drive`: how fast a straight-line km goes by car here, for the "about 20 min drive" on a card: minutes = km x `minutesPerKm` + `plusMinutes`. Left out it is a city's pace (1.6 and 5). Towns joined by freeways are quicker per km: Livermore is 0.85 and 7. Fit it to six or eight drives a local would know (the next town over, the far edge of the area), and check that the 30 minute reach takes in the towns people really think of as close.

### 2. Zones

Fill `places.json`: the town itself, each neighborhood a listing might name, and the towns within reach. For each: `id`, `name`, `aliases` (lowercase words that mean it in a listing), `geocodeQuery`, and `wide: true` on anything too big to say what is "nearby" (a whole town). Then:

```
npm run geocode -- chico
```

It fills the map points, inside the area's box, one request a second, cached, and waits a minute when OpenStreetMap is busy. Read its "To review" list. While researchers are still writing, `-- <id> --zones-only` places only the zones and venues, and `--spots-only` leaves the calendar files alone, so no file is written under a researcher. A fallback answer can be far off (in San Francisco, "30 Pier" found Pier 45, and an address for Grace Cathedral found another hill): check each against its neighborhood, and try a named query ("Red's Java House") before an address.

### 3. Event feeds

Only official machine-readable feeds from the organizers themselves: RSS, Atom or iCalendar. Read robots.txt first and never work around a refusal.

Once the places are in (step 5), run `npm run events:discover -- <id>` with `--site` for the visitor bureau, the fairgrounds and any big venue that is not a place, then again with `--add`. It checks every organizer site the area knows for a feed and adds the ones with future dated events. Livermore's first run found the Bankhead's 50 shows, the fairgrounds, the Blackhawk Museum, the Niles Canyon Railway and three wineries. Read what it added before committing. A site named with `--site` is a guess until its own front page says who it is: in Lathrop (December 2026) `thestatetheatre.org` turned out to be a theater in Pennsylvania, not Modesto's State Theatre (`thestate.org`), and its shows would have filled What's on. Check each feed's homepage title and town, and an event or two, before committing.

Where to look, in the order that has paid off: the performing arts center, the college or university calendar, the visitor bureau, the city and the park district, the library, the downtown association, museums and gardens, the winery or brewery association, farmers markets, bookstores and music venues.

Addresses worth trying on a calendar page (all seen working in December 2026):

- WordPress with The Events Calendar: `/events/?ical=1`. Full entries with times and venues. The same calendar also answers at `/?post_type=tribe_events&ical=1`; where robots.txt keeps us out of `/events/`, that other door is a way around it and is not used (`events:discover` skips it).
- The same sites' `/events/feed/` is usually titles and links with no date. Not usable: a listing without a date is dropped.
- Bibliocommons libraries: `https://gateway.bibliocommons.com/v2/libraries/<library>/rss/events?locations=<branch>`, with `"dates": "fields"`: each item carries its own day, hours and branch.
- CivicPlus city sites: `/RSSFeed.aspx?ModID=58&CID=All-calendar.xml`, also `"dates": "fields"`. Mostly meetings, which triage drops.
- A calendar whose times carry `TZID=UTC` comes from a WordPress site that never set its time zone: the hours are the ones on its own wall, and `pipeline/ics.ts` reads them that way (Fort Mason Center, Chico Performances). After adding a feed, look at What's on once: a tour at 5 am is this mistake.
- Trumba: `https://www.trumba.com/calendars/<name>.ics`. Localist and CampusGroups: `/events.ics`.

Add each to `sources.json` (fields are explained in `pipeline/sources.ts`), with `place` set for a one-venue or one-town source. A feed that covers more than one area (Funcheap covers the whole bay) is listed once, where it started, with `alsoFor` naming the other areas: it is fetched once, and each of those areas reads its listings for itself, with its own triage (what is near it) and its own record in `seen.json` (keys after the front door's start with the area's id). Then:

```
npm run feeds:check
npm run collect -- --all
npm run pipeline -- --dry
```

The dry run shows what would be kept and which listings found no zone. Add zones and venues until few are "unknown".

### 4. Hikes and views, in depth

The part of an area people trust most, so it gets the most care. One entry is one outing two people can actually do: a named route from a named trailhead, or a named viewpoint. A big park gives several entries (a short loop, a long one, a sunset spot).

For every hike, from the park agency's own page and its trail map (never a hiking site or a blog; if a route is found there, confirm each number on the park's own page):

- `trail`: the route as the park's map names it, and the miles, the climb in feet and the shape (loop, out and back, one way) wherever the park states them. What it does not state is left out, never estimated. The card shows it under the name: "Ridge Loop · 4.5 mile loop · 1,200 ft climb".
- `address`: the staging area or trailhead by name and road.
- `hours`: gate hours, which change by season (`until` on a seasonal row), or sunrise to sunset when that is what the page says.
- `costForTwo`: the parking or entry fee for one car.
- `seasons` and `bestTime`: a waterfall's real months; summer left out of an exposed climb only when the park itself warns about heat.
- `tips`: the one thing that matters most: no shade, a gate that locks, dogs, poison oak, cattle, a permit.

For every view: `view` (what is seen, 12 words at most), how far it is from the car, and whether it is a sunset or a sunrise spot. A drive-up counts as much as a summit.

Where a park gives no mileage for a route, say so in the hand-over notes rather than borrowing a number.

### 5. Other places

By hand, each from its own official page, the same way the East Bay was built (CLAUDE.md, house rules): a URL that was actually opened, hours only from the official page, a price only when the page gives one, `lastVerified` today. Expect to drop many candidates: on the first pass nearly half were closed, unbookable or without dates.

Start from the visitor bureau's and the downtown association's own index pages (never a review site), and aim past the floors: outdoors first (parks, trails, viewpoints, water), then culture and things to do (theaters, museums, music rooms, bookstores, games, classes), then food.

### 6. Food

```
npm run food:find -- chico
```

writes a working list to `.cache/` (git-ignored) of places that clear the rating bar, are trading and have their own website. It is a list of leads, not data. For each one worth a date: open its own website, write the spot from that page (cuisine in its own words, one `cuisineFamily`, hours, price, booking), and when done delete the list. Then:

```
npm run ratings -- chico
```

records each place's Google id and our verdict. Both commands need the key (below). Without it, food can still be added by hand from official pages; it shows as "not checked yet" and stays in the jar until a check says otherwise.

Leave chains out. Prefer places two people would dress up a little for, or that are a small adventure, over places that are merely good.

### 7. Rules and venues

- `recurring.json`: farmers markets, first Fridays, weekly music nights, monthly stargazing: anything on a pattern, with exact days and hours from the organizer's page.
- `annual.json`: the season's fixtures, offered only while `nextDates` (from the official page) is set.
- `venues.json`: the rooms listings name most. `geocodeQuery`, `aliases`, then `npm run geocode`.

### 8. Measure it

```
npm run geocode -- chico
npm run validate
npm run links:check -- chico
npm run area:audit -- chico
npm run area:factcheck -- chico sample
```

- `links:check` opens every official page once and records the result in the area's `quality.json`.
- `area:audit` prints completeness, where the food was found (press, directory, own site), reach, price and cuisine spread, the week ahead evening by evening, the calendar, then the gates and what a person should look at (duplicates, a site that gives two sets of hours, hours about to run out, a page shared by two places, a calendar entry that is also a place).
- `area:factcheck ... sample` draws 51 random entries across all files and writes a brief, `.cache/factcheck/<id>/brief.md`, for a checker who did not write them (an agent given only that brief, or a person). The checker writes its answers to the file the brief names; then `area:factcheck -- chico score` measures them and lists every wrong fact. Fix those, look for the same mistake elsewhere, and if any entry was wrong, run `sample --more 51` for a fresh round of entries not drawn before; the gate is judged on that round alone.

Then `npm test`, `npm run build`, and look at `/<id>` at phone size: the home screen says "Around <city>", three or four draws, What's on, Settings, About (the credits name the area's own feeds).

Then look at `/<id>` at phone size: the home question, three or four draws, What's on, Settings (the home label says the square's `label`), About (the credits name the area's own feeds).

**Holiday closures.** Between October and January, run `npm run hours:holidays -- <id>` and write what it finds into `hours.closed`, then run it again with `--recorded`, which reads the places that already have a closure for the day missed beside it (a restaurant shut December 23 to January 1 had only one private event written down). For a run of shows in `annual.json`, read the days of the run one by one: the dark nights go in `exceptions`, and `dailyEnd` is `null` when the hours differ by day. The brief asks researchers for these and they are still the most common thing a fact check finds missing (the East Bay and Petaluma, December 2026).

### 9. Open it and hand it over

Open an area once every other gate in `area:audit` passes and a full fact-check round has been run, every wrong fact fixed and the same mistakes swept across the list: set `"status": "open"` in `area.json` and push. A small town may fall one short of the evening gate on a quiet weeknight (Chico on Tuesdays, December 2026): open it and say so plainly, never pad the list to pass. A valley town has few hikes and views (Lathrop, December 2026: 12 and 6 on the valley floor, every one a park's own stated route): the aims say so, and the list is not padded with routes no park describes. Where the area's own newspaper and television sites refuse automated readers (Redding, December 2026: the Record Searchlight, KRCR and Action News Now all do), the press gate can fall a little short through no fault of the list; open it, say so, and let the rating bar settle it once the key is set. Count a pick from the last decade or so: a review from fifteen years ago says little about tonight. A clean round of 51 is the standard each area keeps working toward, a round each quarter (the first rounds in Livermore found about one entry in seven with something wrong, mostly holiday and seasonal closures, so a clean round takes the fixes of a round or two before it). The daily run, the feed checks and the rating checks take it in from the next run with no other change.

Hand it over as a link: in Settings, "Send Date Jar to someone", pick the area, send. Or by hand: `https://<site>/<id>`. On an iPhone: open it in Safari, Share, Add to Home Screen. The app added from that link opens in that town. Settings shows an Area choice once more than one area is open, for anyone who moves.

## Keeping an area fresh

- **Every month** `upkeep.yml` opens every official page in every area and runs the audit, and commits each area's `quality.json`. A page that stopped answering is often a business that closed: read it, and if it has, set the place's `status` to `closed` and add it to `dropped.json`.
- **Every quarter** draw a fresh fact-check sample for each area and have it checked. The share of wrong entries over time says how fast that city goes stale.
- **Within a year** every place is read again from its own page (the audit lists any not read in 180 days); a new opening within 90 days, because new places close most often.
- **Before each season** the calendar researcher reads the annual events whose usual months are coming, for next year's dates.

## The food bar

Every place to eat or drink (any kind in the food group) is held to one bar, the same in every area (`lib/quality.ts`):

- at least 4.3 on Google Maps
- from at least 50 reviews (under that an average is mostly noise)
- a place open under six months needs 20, and is held to 50 once it is old enough
- a place already in is only dropped under 4.2, so one that sits on the line does not come and go
- a place Google marks closed is taken out

`npm run ratings` asks Google's Places API for each place about once a month, 25 places a run, and writes only the place's Google id and our verdict with the day (`quality` on the spot). The rating and the review count are never written to a file, a log or a commit: Google's terms allow keeping a place id and nothing else. A place under the bar stays in its file and is left out of the jar when the site is built, so the next check can bring it back.

A place that has never been checked stays in. The bar must never empty the jar because a check has not run.

An area may lower `minReviews` in its `area.json` (`"foodBar": { "minReviews": 30 }`) where a town is small enough that good places have few reviews. It does not lower the rating without Blake saying so.

## The rating key

The checks need a Google Maps Platform key, which only Blake can make (it needs his Google account and a billing account). Until it exists nothing is asked and nothing changes. Blake decided on 2026-12-14 not to set one up ("I dont want to pay for google api"): food is chosen from independent press and guides that allow Claude-User, and from official pages, and the key is not offered again. The steps below stay for the record.

1. In Google Cloud Console: make a project, set up billing, and switch on "Places API (New)".
2. Make an API key and restrict it to Places API (New).
3. Under the API's quotas, set the requests per day to 30. That is a hard stop: Google gives 1,000 rating lookups a month free, and 30 a day cannot pass it.
4. Add the key in GitHub: the repository's Settings, Secrets and variables, Actions, New repository secret, named `GOOGLE_PLACES_API_KEY`. For a local run, the same name in `.env.local`.

Never paste the key into a file that is committed, a message or a log.

What Google's terms say, as read on 2026-12-13: place ids may be kept indefinitely; ratings may not be stored; reading ratings off Google's pages with a script is not allowed, which is why this goes through the API. The terms do not say either way whether our own yes or no, worked out from a rating, may be kept. That is a small grey area, and whether to make the key knowing it is Blake's call. Until he does, the scripts stay unused and food is chosen by hand as before.

## Not built yet

Say so plainly when one of these would matter, and build it before promising the area.

- **Pacific time only.** `timeZone` accepts only `America/Los_Angeles`, and the clock code (`lib/picker/time.ts`, the calendar files, the pipeline's dates) assumes it. An area in another zone needs that work first.
- **The East Bay and Livermore both ways.** Livermore names the East Bay; the East Bay names San Francisco but not Livermore yet. Naming it is one line in area.json now (a neighbor's ideas weigh less, see step 1); look at the East Bay's draws afterwards, as was done for San Francisco.
- **Paid ticketing listings.** Ticketmaster's and SeatGeek's free developer programs list big-venue shows with dates, but need a key Blake makes and their terms read for keeping and showing listings. Not built.
- **Quotes for each fact.** The guidance on AI research is to keep a short quote from the source beside every fact. The catalog is public, so quotes are kept out of it; the independent sample check stands in for them, and the checker's quotes stay in `.cache/factcheck/`.
- **Kinds tied to one town.** A kind can carry `areas` in `kinds.json` (the BART ride is East Bay only). A new town's own thing (a tram, a river tube run) is a new kind with its `areas` set.

## Head start: what the feed check found (2026-12-13)

A dry run, robots.txt obeyed, nothing added yet. Check each again before use.

**Livermore and the Tri-Valley.** Usable now: Firehouse Arts Center, Pleasanton (`firehousearts.org/calendar-events/?ical=1`); the Dublin, Pleasanton and San Ramon libraries (Bibliocommons); City of Dublin and Town of Danville (CivicPlus, mostly meetings). Titles without dates: Livermore Arts and the Bankhead, Wente, Blackhawk Museum, the fairgrounds, Visit Tri-Valley. No feed found: Livermore Downtown, Pleasanton Downtown, the wine association, LARPD. Refused: the City of Livermore's site. So Livermore's own nights out (the Bankhead, the wineries, downtown) will mostly come in as hand-made rules.

**Chico and Butte County.** Usable now: Chico Performances at Laxson (`chicoperformances.com/events/?ical=1`), Chico State's CatsConnect (`catsconnect.csuchico.edu/events.ics`, a week ahead only), Butte College, North State Symphony. No feed found: Butte365 (the county's calendar), Downtown Chico, the park district, the farmers market, the community theaters. Refused: Sierra Nevada Brewing's events, the Chico State main calendar. Paradise and Oroville have almost nothing published as a feed.

Index pages to start places from: `visittrivalley.com/activities-and-things-to-do/`, `lvwine.org/wineries.php`, `livermoredowntown.com/explore/eats-drinks-and-treats`; `explorebuttecounty.com/taste/restaurants`, `explorebuttecounty.com/stories/top-20-things-to-do-chico`, `downtownchico.com/things-to-do.htm`.
