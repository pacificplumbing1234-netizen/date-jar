<!-- slice: calendar | title: Things on a calendar | file: recurring.json and annual.json -->
**Things on a calendar in {{AREA}}**, from organizers' own pages, plus a search for more event feeds. You write `data/areas/{{AREA_ID}}/recurring.json` and `data/areas/{{AREA_ID}}/annual.json` (the shapes are below; they differ from the spot shape above, so ignore that section), and add places you weighed and left out to `dropped.json` as above.

**1. recurring.json: what repeats on a pattern** (target at least {{TARGET}}). Farmers markets, weekly or monthly music nights at a public venue or a winery, art walks, public stargazing nights, ranger and naturalist walks on a fixed schedule, free museum days and monthly open houses, summer concert series and outdoor movies (paused until next season's days are posted). Exact days and hours as the organizer's page states them.

```json
{
  "id": "town-saturday-farmers-market", "kind": "farmers-market", "name": "...", "venue": "...", "address": "...", "city": "...",
  "neighborhood": null, "geocodeQuery": "...", "cost": { "free": true, "minPerPerson": null, "maxPerPerson": null, "note": null },
  "rsvpRequired": false, "setting": "outside", "vibes": ["social", "chill"], "minutes": 75, "exceptions": [],
  "lastConfirmed": "{{TODAY}}", "confirmPattern": "farmers market", "summary": "...", "note": null,
  "url": "https://the-organizers-own-page", "sourceUrl": "https://where-you-found-it", "status": "active",
  "pattern": { "type": "weekly", "weekday": 6 }, "startTime": "09:00", "endTime": "13:00",
  "monthsOff": [], "seasonStart": null, "seasonEnd": null
}
```

- `kind`: one of `farmers-market`, `stargazing`, `guided-walk`, `free-museum-day`, `art-walk`, `gallery-opening`, `talk-lecture`, `outdoor-movie`, `bike-party`, `street-fair`, `festival`, `holiday-market-lights`, `seasonal`, `live-music-free`, `live-music`, `comedy-show`, `theater`, `dance`.
- `pattern`: `{ "type": "weekly", "weekday": N }` (0 = Sunday) or `{ "type": "nth-weekday", "nth": 1, "weekday": 5 }` ("first Friday"; `nth` 1 to 4, or -1 for the last). A series on select dates only (not every week) is not weekly: leave it out or make it annual entries with real dates.
- `startTime`/`endTime` "HH:MM" or `null`. `monthsOff`: months it does not run. `seasonStart`/`seasonEnd`: "MM-DD" for part of the year. `exceptions`: dates the page says it is off.
- `cost.free`: `true` only when the page says free or the event is plainly free to attend (a public market); `null` when unknown.
- `confirmPattern`: lowercase words that would appear in its title in a listings feed. `summary`: one sentence, 20 words at most.
- `status`: `"paused"` when the season is over and next season's days are not posted (kept, not shown).

**2. annual.json: the year's fixtures** (target at least {{TARGET}}). Festivals, street fairs, wine and food weekends, parades, holiday lights, seasonal ice rinks, car shows, signature tastings. Same fields as above, except no `pattern`, `startTime`, `endTime`, `monthsOff`, `seasonStart`, `seasonEnd`; instead:

```json
"usualMonths": [3], "usualTiming": "A weekend in late March",
"nextDates": { "start": "YYYY-MM-DD", "end": "YYYY-MM-DD" }, "dailyStart": "12:00", "dailyEnd": "16:30", "daysOfWeek": null
```

`nextDates` only when the organizer's page states the current or next edition's dates (a single day has `"end": null`); otherwise `null`, and the entry waits. Never carry last year's dates forward. An edition that has ended gets `null` unless next year's dates are posted.

**3. More event feeds** (in your report, not a file). `npm run events:discover -- {{AREA_ID}}` has already checked every organizer site in the catalog; look beyond it, at organizers that are not places (the visitor bureau, the fairgrounds, a college, the library), and name each site you find so it can be run with `--site`. For each organizer with a calendar (venues, wineries, theaters, libraries, colleges, park districts, the visitor bureau), read robots.txt first, then try on its calendar page: `?ical=1` and `/events/?ical=1` (WordPress with The Events Calendar), a "Subscribe" or "Export" link, `/events.ics`, a public Google Calendar `.ics`, Trumba, Localist, Bibliocommons (`https://gateway.bibliocommons.com/v2/libraries/<library>/rss/events?locations=<branch>`), CivicPlus (`/RSSFeed.aspx?ModID=58&CID=All-calendar.xml`). For every feed that answers with dated future events: organizer, town, feed address, type, robots verdict, number of future items, and whether items carry a start time, a venue and a link to the event's own page. Feeds that give titles without dates are not usable: list them separately.

Where to start: {{INDEX}}

Check both files with `npm run data:check -- data/areas/{{AREA_ID}}/recurring.json` and `.../annual.json` until they say ok.
