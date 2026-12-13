# Date Jar: Build Plan for Claude Code

Working title. Owner: Blake. Written Dec 10, 2026. A date night picker for two people (Blake and his partner), built on the same skeleton as Good News Daily.

**Goal for day 1:** Blake opens a link on his phone, sets when, how long, how far, inside or outside, vibe and budget (or sets nothing), taps **Surprise us**, and gets one real, local idea that fits the weather, with a working map link and a cost estimate for two. Events for the next two weeks come in on their own. Nothing private ever lands in the repo.

---

## 0. Instructions for Claude Code

1. Read this whole file before writing code. Build in the milestone order in section 13.
2. Clone the Good News Daily repo first and reuse its pieces (section 4): `git clone https://github.com/pacificplumbing1234-netizen/good-news-daily`. Read its `PLAN.md` and `CLAUDE.md`. Its day-1 decisions and lessons apply here unless this file says otherwise.
3. Install Blake's UI skills and use them for every interface decision: `npx skills@latest add emilkowalski/skills` (`emil-design-eng`, `apple-design`, `mobile-native`, `review-animations`, `pick-ui-library`).
4. **Never write the home address or home coordinates into any file in the repo**, including this plan, tests, fixtures, commit messages and logs. See section 10.
5. Never use em dashes or en dashes in UI copy, prompts, generated text or docs. Use commas, periods, or parentheses.
6. Blake works from his phone. Keep messages to him short. When a decision is his, use the default in section 15, note it, and keep going.

---

## 1. What we're building

A phone-first web app (PWA) with one job: end the "I don't know, what do you want to do?" loop.

- **Two buttons, one engine.** Filters narrow the pool. **Surprise us** draws one idea at random from what's left (weighted toward new-to-us things). **Show me 3** shows the three best fits, each a different kind of thing.
- **Filters (all optional):** when, time available, distance, inside or outside, vibe, budget.
- **Real and current.** Evergreen spots (hikes, sunset spots, picnic spots, brunch, restaurants), recurring local things (First Fridays, free museum days), seasonal events and festivals, and this week's free and cheap events.
- **Remembers.** What we did, whether we'd do it again, photos and notes from the night. Novelty is computed from that history.
- **For two.** Both phones see the same history. One reroll each on Surprise us, so random stays random.

Not in v1: booking, payments, social features, a native app, AI at tap time.

---

## 2. Principles

1. **The catalog is the product.** Generic ideas are free everywhere. What makes this worth having is real places, real dates, and our own history.
2. **AI tags in batch, code picks.** Claude Haiku tags listings once in the pipeline. The picker is plain code running on the phone: instant, free, predictable.
3. **Facts from the source only.** Never invent hours, prices, addresses or dates. Missing means null, shown as "check the listing."
4. **A past event is a ruined night.** Anything without a parseable date is dropped. Past items are pruned daily. Every card links to the source so we can double-check.
5. **Novelty matters.** Research on couples (Arthur Aron and colleagues) found that doing new and exciting things together does more for a relationship than doing pleasant, familiar ones. The picker leans toward new-to-us.
6. **Free and cheap first.** Budget is a first-class filter, and cost estimates include the bridge toll and parking when a trip crosses into SF.

---

## 3. Data model: kinds and instances

There is a lot of variety inside one activity (ten sunset spots, forty brunch places). So the catalog has two levels:

- **Kind:** a type of date. "Sunset spot", "New restaurant", "Free museum day", "Street fair", "Hike", "Comedy show", "Picnic", "Cook a new cuisine at home".
- **Instance:** a specific spot or dated event that belongs to one or more kinds.

Novelty works on both levels (never done this kind, never been to this place), and the picker draws a kind first, then an instance, so 40 brunch spots can't crowd out everything else.

### Kind

```ts
type Kind = {
  id: string;                 // "sunset-spot"
  name: string;               // "Sunset spot"
  group: "outdoors" | "food" | "culture" | "active" | "events" | "home" | "micro-adventure";
  vibes: Vibe[];              // "cozy" | "active" | "adventurous" | "romantic" | "social" | "chill"
  setting: "inside" | "outside" | "either";
  timesOfDay: ("morning" | "midday" | "afternoon" | "evening" | "night")[];
  typicalMinutes: number;
  typicalCostForTwo: [number, number];  // USD range
  source: "spots" | "events" | "template"; // template = no instance needed (home dates)
  blurb: string;              // one plain line
};
```

### Spot (evergreen)

```ts
type Spot = {
  id: string;
  kinds: string[];            // ["sunset-spot", "picnic"]
  name: string;
  city: string;
  neighborhood?: string;
  lat: number; lng: number;   // public place coordinates, from OSM or the official site
  costForTwo: [number, number] | "free";
  setting: "inside" | "outside" | "either";
  vibes: Vibe[];
  minutes: number;
  bestTime?: "sunrise" | "morning" | "sunset" | "night" | null;
  seasons?: ("winter" | "spring" | "summer" | "fall")[];
  bookingNeeded?: boolean;
  tips?: string;              // our words, max 15 words ("bring a blanket, it gets windy")
  url: string;                // official page Claude Code actually opened
  sourceUrl: string;          // where we learned about it
  lastVerified: string;       // YYYY-MM-DD
  status: "active" | "closed" | "seasonal-closed";
};
```

### Event (dated, from feeds)

```ts
type Event = {
  id: string;
  kind: string;
  title: string;              // our cleaned title
  occurrences: { start: string; end?: string }[];  // ISO, America/Los_Angeles
  venue?: string;
  city?: string;
  neighborhood?: string;
  zone: string;               // see section 7
  cost: { free: boolean; minPerPerson?: number; maxPerPerson?: number; note?: string };
  rsvpRequired: boolean;
  setting: "inside" | "outside" | "either";
  vibes: Vibe[];
  minutes?: number;
  dateScore: number;          // 6 to 10, from triage
  summary: string;            // our words, one sentence
  url: string;                // the source listing
  source: string;             // "funcheap"
  firstSeen: string;          // for "just added"
};
```

### Recurring and annual rules (hand-made)

`data/recurring.json` holds things that happen on a pattern: "first Friday of the month", "every Saturday", "second Friday". `data/annual.json` holds yearly festivals with a usual month window. Each rule has `monthsOff`, `exceptions` (cancellations), `lastConfirmed`, and a `confirmPattern` used to match a Funcheap listing. The pipeline expands rules into dated occurrences for the next 30 days. When a matching listing appears in the feed, the occurrence is marked confirmed; otherwise the card says "usually happens, check before you go."

Example of why this matters: Oakland First Fridays' 2026 schedule had January and February off and November canceled.

### Private data (Supabase only, section 10)

`households`, `members` (two emails), `settings` (home location, default budget, default distance, names, toll and parking assumptions), `dates` (planned and done, the item, who rerolled), `ratings` (per person: Again / Good / Not for us), `swipes` (per person, per spot or kind: yes / never), `log_entries` (notes and photos during and after a date).

---

## 4. Reuse from Good News Daily

Copy these and adapt. Do not rewrite what already works.

| GND file | Use here |
|---|---|
| `pipeline/llm.ts` | As is: Haiku 5.5, `messages.parse` with zod, usage and cost tracking, the 60K input guard |
| `pipeline/fetch.ts`, robots helper | As is: polite fetching, custom User-Agent, robots.txt matching |
| `pipeline/normalize.ts` | Feed parsing and boilerplate stripping |
| `pipeline/dedupe.ts` | Title-token Jaccard, now applied after stripping the date prefix |
| `pipeline/repeats.ts` | Reworded-repeat check, adapted for events (same event, two listings) |
| `pipeline/store.ts` | JSON helpers and `pacificDate()` |
| `pipeline/check-feeds.ts` | Feed health, plus item count and time span per fetch (section 6) |
| `.github/workflows/daily.yml` | Template for both workflows |
| `components/Feed.tsx`, card and drawer | The swipe stack becomes "Swipe together" (section 9) |
| `lib/progress.ts` | Safe localStorage wrapper for day-1 settings |
| `app/manifest.ts`, icons script | PWA basics |

Lessons that carry over, already learned the hard way:

- Thinking counts toward `max_tokens`. Keep the 16000 cap and halve-and-retry on batches.
- Make required fields required in the schema (GND made the evidence stage required after run 1). Here: `start`, `kind`, `cost.free`.
- Plan for duplicates from day one. GND needed three passes (token overlap, own-headline check, model repeat check).
- Busy feeds sometimes serve a stale cached copy. Keep the dated-query retry.
- A blanket "when in doubt, reject" line cut a GND run to 20 stories. Write specific rejections instead.
- Tune from real runs, not theory. Run manual 72h windows before trusting the schedule.

---

## 5. Architecture

```
GitHub Actions
  collect.yml   every 2 hours (odd minute): fetch Funcheap + other feeds, store new raw items
                in data/inbox/, commit only if something new. No model calls.
  daily.yml     ~4am Pacific: parse + dedupe inbox, Haiku triage/tag, expand recurring and
                annual rules, prune past items, write data/events.json (next 21 days),
                data/report/YYYY-MM-DD.json; Mondays run feeds:check; ping Supabase.
  Vercel redeploys on the daily commit (collector commits skip the build, see below).

Next.js site (static catalog + client picker)
  data/kinds.json, data/spots/*.json, data/events.json, data/recurring.json, data/annual.json
  Picker runs in the browser: filters, weather (Open-Meteo, live), history (Supabase), scoring.

Supabase (private): auth (magic link, two allowed emails), settings, history, swipes, log, photos.
```

**Why this shape.** The catalog is public Bay Area information, so it stays in git like GND (free history, easy rollback, `data/hidden.json` to kill an item). Everything about us is private and lives behind login in Supabase. The repo can stay public, which avoids the Vercel Hobby block on bot commits to private repos and keeps Actions free.

**Collector builds.** Set Vercel's Ignored Build Step (`ignoreCommand` in `vercel.json`) so commits that only touch `data/inbox/` don't trigger a deploy.

**Supabase gotchas (from GND research):** new projects since May 30, 2026 need explicit `GRANT` statements plus RLS policies for every table, in the same migration that creates it. The free plan pauses a project after a week of low activity, so the daily workflow makes one tiny authenticated read to keep it awake.

### Stack

| Piece | Choice |
|---|---|
| Site | Next.js (same version as GND), App Router, TypeScript, Tailwind |
| Drawer and toasts | Base UI Drawer and Sonner, per `pick-ui-library` (same as GND) |
| Icons | lucide-react |
| Auth and data | Supabase (Auth magic link, Postgres with RLS, Storage for photos) |
| LLM | Claude Haiku 5.5 (`claude-haiku-5-5`), pipeline only |
| Weather and sunset | Open-Meteo forecast API, called from the browser, no key |
| Feeds | `rss-parser`, `p-limit`, `zod`, `tsx` (same as GND) |
| Maps | Google Maps URLs (deep links, free, no key) |

---

## 6. Sources

### Rules (same as GND)

- Official RSS or Atom feeds only. Respect robots.txt. Never scrape, never work around a block.
- Store facts (name, date, time, price, venue, city). Write summaries in our own words from the feed's own text. Always credit and link the listing.
- One custom User-Agent with a contact email, set in `lib/site.ts`.

### What we use

| Source | Gives us | How | Notes found on Dec 10, 2026 |
|---|---|---|---|
| **Funcheap** (recently added events) `https://feeds.feedburner.com/funcheapsf_recent_added_events` | Free and cheap events across the Bay Area, the backbone for "this week" | RSS, polled every 2 hours, accumulated in `data/inbox/` | Only 10 items per fetch, and the newest six alone spanned about 5.5 hours, with some arriving in bursts, so polling every 2 hours is the whole game. Titles carry date and price ("12/11/26: Name - FREE"). Multi-day events appear once per date. No venue or region field; venue is sometimes in the description. `sf.funcheap.com/region/east-bay/feed/` redirects to this same feed. |
| **Berkeleyside and The Oaklandside** main feeds | Nosh restaurant openings, East Bay events coverage | Main feeds (GND already reads them fine); keep only Nosh openings posts by title and category | The Nosh openings tag feed (`/tag/nosh-openings/feed/`) was refused under robots.txt when checked, so use the main feeds unless robots.txt allows our User-Agent there. Extract facts only (name, address, city, cuisine, opened date). |
| **Hand-made recurring and annual rules** | First Fridays, Art Murmur, free museum days, bike parties, farmers markets, street fairs, holiday markets | `data/recurring.json`, `data/annual.json`, confirmed against Funcheap listings | Verify each rule against an official page when seeding. Re-check annual dates every January. |
| **Evergreen spots** | Hikes, sunset spots, picnic spots, brunch, restaurants, micro-adventures | Claude Code researches once (milestone 2), every entry with a URL it actually opened | Re-verify each quarter (`lastVerified`). |
| **Open-Meteo** | Hourly rain chance, temperature, wind, daily sunset | Browser fetch, no key | Free for non-commercial use under 10,000 calls a day. Data is CC BY 4.0, so credit it on the About page. |
| **OpenStreetMap (Nominatim)** | Coordinates for seed spots | One-time, at most 1 request a second, custom User-Agent, cached in `data/geocache.json` | The policy strongly discourages periodic geocoding from apps, so never geocode events on a schedule (section 7 explains how events get a location instead). Credit OSM. |
| **Google Maps URLs** | Directions, hours, reviews, photos | Deep links only | Free and keyless. Link with the name and address; add `query_place_id` later if we ever store place IDs. |

### What we don't use, and why

- **Eventbrite API:** public event search was shut down in 2019 to 2020. The API only covers your own organization's events.
- **Yelp Fusion API:** paid after a 30-day trial, plans start around $229 a month.
- **Google Places API (v1):** not needed. If we later want hours and ratings inline, the free monthly caps are 10,000 (Essentials), 5,000 (Pro) and 1,000 (Enterprise) calls per SKU. Store only the `place_id` and fetch details live when a card is shown.
- **Scraped calendars (Do the Bay, Visit Oakland, EBRPD's calendar page):** only if a real feed or iCal export exists. Check during milestone 5; skip otherwise.

### Candidates to check in milestone 5 (add only if they pass `feeds:check`)

Eater SF RSS (`sf.eater.com/rss/index.xml`), SF Standard food and drink feed, KQED arts, an iCal export from ebparks.org if one exists, The Bold Italic events. Yield beats quantity: if `events.json` has fewer than 25 date-worthy events for the next 14 days for three days running, add sources before loosening the bar.

---

## 7. Pipeline spec

```
collect:  fetch feeds -> normalize -> drop items already in inbox/seen -> append to data/inbox/YYYY-MM-DD.json
daily:    load new inbox items
          -> parse title (code first): date prefix, price suffix, "(Dec. 8-27)" ranges
          -> group repeats of the same event (same cleaned title + venue) into one Event with occurrences
          -> dedupe across sources (GND Jaccard + repeats.ts)
          -> Haiku triage + tag (batches of ~25)
          -> locate (zone)
          -> expand recurring + annual rules for next 30 days, mark confirmed when a listing matches
          -> prune: past occurrences, items in hidden.json, closed spots
          -> write data/events.json, data/seen.json, data/report/YYYY-MM-DD.json
          -> Mondays: feeds:check
          -> ping Supabase
```

**Parse in code first.** Funcheap titles look like `12/11/26: Walnut Creek on Ice ('Til Jan. 18, 2027) - $23.95`. A regex gets the date, the cleaned title and the price for most items. The model fills in only what code can't (start time from the description, venue, multi-day ranges). Drop anything with no parseable date.

**Locate without geocoding events.** Assign each event to a zone:
1. Known venue in `data/venues.json` (hand-made, grows over time; e.g., "Mesa Maguey", "La Peña Cultural Center").
2. City or neighborhood (from the title, description or category, e.g., "Downtown San Francisco", "(Berkeley)") mapped to a centroid in `data/places.json` (Oakland and Berkeley neighborhoods, Emeryville, Alameda, Albany, Richmond, Walnut Creek, SF neighborhoods, Marin, Peninsula).
3. Unknown: keep it, mark the location "approximate" and show the source link.

Neighborhood-level precision is enough for distance bands. Travel time is an estimate (section 8), and the Maps link gives real directions.

**Triage + tag prompt (draft, `pipeline/prompts/tag.md`):**

```
You curate Date Jar, a date night picker for one couple in their 30s and 40s who live in
the East Bay. For each event listing, decide whether it would make a good date for two adults,
then tag it. Use ONLY facts in the title and description. Never invent a time, price,
venue or address. If a field is not stated, return null.

Keep (dateScore 6 to 10): things two adults would enjoy together. Live music, comedy,
festivals, street fairs, night markets, art walks, museum free days, outdoor movies,
talks and lectures, dance nights and classes, food and drink events, seasonal markets and
lights, nature walks and naturalist programs, unusual one-offs.

Reject (keep = false):
- Kids-only or family-only programming, school events
- Singles, speed-dating or dating mixers
- Networking, conferences, job fairs, health fairs, sales pitches
- Religious services, political rallies, campaign or protest events
- Online-only events, sold-out events, anything outside the Bay Area
- Galas or passes over $150 a person

Scoring: 10 = memorable and unusual. 8 = clearly fun. 6 = fine filler.
Add 1 if free. Subtract 2 if it is mostly promotion for a business.

kind: one id from the provided kinds list.
summary: one sentence, max 20 words, plain words. whyFun: max 10 words.
Never use em dashes.
```

Validate every response with zod. Keep `seen.json` for rejected items too, so we never pay to tag the same listing twice (GND decision).

**Openings (weekly, inside the daily run):** for new Nosh openings posts, extract facts per restaurant (name, address, city, cuisine, opened date) into `data/spots/new-openings.json` with kind `new-restaurant`, `firstSeen`, and a link to the article. Openings older than 120 days drop the "new" boost but stay as spots.

**Cost:** roughly 15 to 30 new listings a day plus a weekly openings post. On Haiku 5.5 that's well under $1 a month. Set a $5 monthly limit on the API key.

---

## 8. The picker (runs on the phone)

### Inputs

| Filter | Options | Default |
|---|---|---|
| When | Tonight, Tomorrow, This weekend, Pick a date | Tonight |
| Time of day | Morning, Afternoon, Evening | From "When" |
| Time available | Up to 2 hours, Half day, Full day | Any |
| Distance | Close (about 15 min), Easy (about 30 min), Adventure (about 60 min) | Easy |
| Setting | Inside, Outside, Either | Either (weather decides) |
| Vibe | Cozy, Active, Adventurous, Romantic, Social, Chill | Any |
| Budget for two | Free, Under $40, Under $100, Splurge | From settings |
| Start from | Home, Where we are now | Home |

### Distance and cost estimates

- Distance: straight-line from the start point to the spot or zone centroid. Drive minutes about `km x 1.6 + 5`, plus 15 minutes when the trip crosses the Bay Bridge. BART-friendly flag on spots near stations. Label every number "about."
- Cost for two = activity + food if the kind implies it + bridge toll + parking. Toll and parking are settings, prefilled: Bay Bridge toll $8.50 (going to $9 with FasTrak on Jan 1, 2027; westbound only) and $20 for SF parking. Show the breakdown in the detail sheet.

### Weather (Open-Meteo, live)

Fetch hourly forecast for the start point (rounded to 2 decimals, about 1 km) for the chosen date.
- Rain chance 50% or more in the window: drop outdoor items when Setting is Either; show a warning when Outside was picked on purpose.
- Below 50°F in the evening or wind over 20 mph: demote outdoor and sunset items.
- Sunset spots get "Get there by [sunset minus 30 min]" using the daily sunset time.
- Show a one-line strip on the main screen: "Sat · 58°F · 10% rain · sunset 4:52pm".

### Hard filters (never relaxed)

Event not on the chosen date or window, past events, closed spots, `hidden.json`, anything either of us marked "never", spots we did in the last 8 weeks (unless rated Again).

### Score

```
score = 1
  + novelty     (+1.0 kind never done, +0.5 spot never visited)
  + freshness   (+0.5 event added in the last 7 days or restaurant opened in the last 120 days)
  + timeliness  (+0.6 last chance or this-week-only, +0.3 seasonal and in window)
  + match       (+0.8 both swiped yes, section 9)
  + affinity    (+0.3 per "Again" on this kind, -0.5 per "Not for us")
then x 0.5 if same group as either of the last two dates (variety)
```

**Surprise us:** draw a kind with probability proportional to the sum of its candidates' scores, then draw one instance the same way. Template kinds (home dates) compete like any other kind. One reroll per person per draw (shown as two small pills with names). **Lock it in** creates a planned date in history.

**Show me 3:** top three by score, each from a different kind.

### Relaxation (when fewer than 3 candidates)

In this order, and tell us what changed ("Nothing within 30 min, showing up to 60"):
1. Setting Either, if weather allows.
2. Budget up 25%.
3. Widen distance one band.
4. Widen the time window (Tonight to This weekend) only if "When" wasn't a specific date.

(Reordered 2026-12-13: half an hour's drive is the default reach for every kind of idea, so the drive grows only after the small changes. The first order put distance first.)

Never relax the hard filters above.

---

## 9. Front end spec

Follow the Emil Kowalski skills. Phone first. Large tap targets. One primary action per screen.

### Main screen

Weather strip at the top. Two big buttons: **Surprise us** and **Plan a date** (opens the filter drawer). Under them, a quiet line: "Next up: [planned date]" when one exists.

### Result card

Kind chip, title, where (neighborhood, "about 20 min drive"), when (event time, or "best around sunset 4:52pm"), cost for two, and one reason line ("New to you", "Opened 3 weeks ago", "Last weekend for this", "You both swiped yes"). Tags for setting and vibe. Buttons: Map, Listing, Add to calendar (a client-generated `.ics` file, no API), Lock it in. Reroll pills on Surprise results. The reveal animation should be quick and tasteful (`review-animations`).

### Swipe together

Reuse the GND swipe stack. Each of us swipes our own phone through the seed spots and kinds: **Yes**, **Skip**, **Never**. Both yes = a match (score boost and a small "It's a match" moment). Either never = hidden for both. This is how we prune the seed list and teach the picker our taste in one sitting.

### Dates

List of planned and past dates. During a date, either of us can add a photo or a note to it (that's the shared log). After the date (next morning), a one-tap prompt: **Again! / Good / Not for us**, per person. Photos are resized on the phone (long edge 1600px, JPEG) before upload to Supabase Storage.

### Settings

Home location (type an address once; geocode it in the browser with a single Nominatim call and store only the coordinates in Supabase), names, default budget, default distance, toll and parking amounts, sign out. About page: how it works, sources and credits (Funcheap, Berkeleyside and The Oaklandside, Open-Meteo CC BY 4.0, OpenStreetMap contributors).

---

## 10. Privacy

- **Nothing about us goes in the repo.** No home address or coordinates, names, history, ratings or photos. Not in data files, tests, fixtures, logs, commit messages or this plan. If local testing needs a home point, use `.env.local` (git-ignored) with a placeholder downtown Oakland point, never the real one.
- The public site serves only the catalog. Everything personal requires login.
- Supabase Auth with magic links. Only the two emails in `members` can sign in (check in RLS and in an auth hook or on first sign-in).
- RLS on every table, keyed by `household_id`. Explicit grants per section 5.
- Open-Meteo gets the start point rounded to about 1 km.
- No analytics.

---

## 11. Seed catalog (milestone 2)

Claude Code researches and writes the seed. Every spot needs a URL it actually opened; no invented places. Target about 120 spots within about 60 minutes of home, weighted to the East Bay, plus 20 recurring rules and 20 annual rules.

### Kinds to start with (about 35)

- **Outdoors:** sunset spot, sunrise spot, hike (short), hike (big), picnic, beach or shoreline walk, botanical garden, farmers market, stargazing, bike ride, paddle (kayak or boat rental)
- **Food:** new restaurant, brunch, cheap eats crawl, dessert crawl, food truck night, takeout + park picnic, cooking class, wine or cider tasting
- **Culture:** free museum day, art walk, gallery opening, live music (free), comedy show, theater, talk or lecture, outdoor movie, bookstore + cafe
- **Active:** dance class or dance night, climbing gym day, roller skating, bowling or arcade, bike party
- **Events:** street fair, festival, holiday market or lights, seasonal (wildflowers, pumpkin patch, ice skating)
- **Micro-adventure:** ferry ride to SF, BART to a stop we've never explored, tourists in our own city, steam train or merry-go-round
- **Home:** cook a new cuisine, themed movie night, game night, at-home tasting

### Seed leads to verify (from listings seen on Dec 10, 2026)

Recurring: Oakland First Fridays (first Friday, Telegraph, 5 to 9:30pm, months off vary), Oakland Art Murmur (First Fridays art walk), Friday Nights at OMCA with Off the Grid, OMCA Free First Sundays, BAMPFA Free First Thursdays, de Young free Saturdays for Bay Area residents, Asian Art Museum free first Sundays, Japanese Tea Garden free admission hour, East Bay Bike Party (second Fridays), Science@Cal lectures, HellaSecret comedy nights, SF State rooftop stargazing nights.

Annual: Bay Area Book Festival (late May, Berkeley), Berkeley Bay Festival (May), Himalayan Fair (May, Berkeley), Hardly Strictly Bluegrass (early October, Golden Gate Park), Gilman District Street Fair, Solano Stroll, Temescal Street Fair, Holidays on Fourth Street (December, Berkeley), Union Square Winter Walk (December), Walnut Creek on Ice (winter).

Spots: Grizzly Peak turnouts, Indian Rock, Cesar Chavez Park, Albany Bulb, Middle Harbor Shoreline Park, Redwood Regional Park, Tilden (Inspiration Point, steam trains, merry-go-round), Huckleberry Botanic Regional Preserve, Sibley Volcanic Regional Preserve, Joaquin Miller Park, Lake Temescal, Lake Merritt (boating center, gondola), Berkeley Rose Garden, Lands End, Bernal Heights Park, SF Bay Ferry from Oakland. Nosh's "takeout and park pairings for picnics" piece is a good lead for the picnic kind.

Restaurants and brunch: seed from Nosh openings in the last 6 months plus a short, well-sourced brunch list for Oakland and Berkeley. Keep this modest (about 30); the openings feed adds to it every week.

---

## 12. Cost

| Item | Monthly |
|---|---|
| Vercel Hobby, GitHub Actions (public repo) | $0 |
| Supabase free plan | $0 |
| Open-Meteo, OSM, Google Maps URLs | $0 |
| Claude Haiku 5.5 tagging | Under $1 |
| **Total** | **About $1** |

---

## 13. Build milestones (in order)

1. **Scaffold.** New public repo `date-jar`. Copy the GND pieces in section 4. CLAUDE.md with house rules (no em dashes, never commit home data, short messages to Blake). Data types and zod schemas from section 3.
2. **Seed catalog.** `kinds.json`, `spots/*.json` (about 120), `recurring.json`, `annual.json`, `places.json` (zone centroids), `venues.json`. One-time Nominatim lookups cached in `geocache.json`. Validate every file against the schemas in CI.
3. **Picker v1 (local only).** Main screen, filters drawer, Surprise us, Show me 3, result card, weather strip, distance and cost estimates, relaxation messages, Maps and calendar links. Settings in localStorage for now. Deploy. **Blake can use it tonight.**
4. **Events pipeline.** `collect.yml` every 2 hours, `daily.yml` at about 4am, Funcheap parsing, grouping, triage and tag, zones, recurring and annual expansion, prune, report. Then three manual runs over a 72h window and tune from the reports.
5. **Sources check.** `feeds:check` with item counts and time spans; flag any feed whose 10 newest items span less than the collector interval. Try the candidates in section 6.
6. **Shared jar.** Built 2026-12-11, differently from the first plan (see the note under this list): two phones linked by a code, dates and the never list shared, a choice of how to decide, one calendar feed. Settings and the home point stay on each phone.
7. **Swipe together + log.** Swipe stack, matches, never list, photos and notes on dates, post-date rating prompt.
8. **Openings.** Nosh openings into `new-openings.json` with the freshness boost.

**Milestone 6 as built (2026-12-11).** The first plan was Supabase with magic-link sign-in for two emails. Three things changed it. A magic link tapped in Mail or Messages opens Safari, which shares no storage with the app on the home screen, so sign-in would land in the wrong place. A free Supabase project pauses after a week without use and has to be resumed by hand. And a couple should not need accounts to share a jar. So: no sign-in, a typed code links the phones (`lib/jar/`), and the store is one small Postgres table on Neon, which sleeps and wakes by itself and is never paused or deleted for inactivity. Photos, per-person ratings and swipes (milestone 7) are not part of this.

Definition of done for day 1 (milestones 1 to 3): the link opens on Blake's phone, Surprise us returns a real idea that respects weather, budget and distance, the Maps link works, and the repo (including history) contains no home address or home coordinates.

---

## 14. What projects like this usually get wrong

- **Catalog rot.** Restaurants close, events end. `lastVerified`, quarterly re-checks, `status`, and a Maps link on every card.
- **The same ten things.** Without history and novelty scoring, random repeats itself. Both are in v1.
- **Choice overload.** Show 3, never 30. Surprise us is the default.
- **Recurring drift.** Months off, cancellations, moved venues. Rules carry exceptions and show "usually happens" until a listing confirms it.
- **Time zones and multi-day events.** Store everything in America/Los_Angeles. Group per-date listings into one event with occurrences.
- **Zero results.** Stacked filters return nothing. The relaxation order handles it and says what changed.
- **Leaking home.** A public repo plus a careless fixture. Section 10.
- **Building past the point of use.** Use milestones 1 to 4 for four date nights before building 7 and 8.

---

## 15. Decision points for Blake

Defaults in bold. Ask only if Blake is around; otherwise use the default and note it.

1. Name: **"Date Jar" working title**.
2. Repo: **public** (catalog only, private data in Supabase) or private with a Vercel deploy hook.
3. Supabase: **new free project**, or a schema in an existing project if both free slots are taken.
4. Partner's email for login (needed at milestone 6).
5. Rerolls: **one each per draw**.
6. Default budget for two: **$60**. Default distance: **Easy (about 30 min)**.
7. Include SF by default: **yes**, with toll and parking in the estimate.
8. "Share while doing it": **read as a shared date log (photos and notes both of us add during the date)**. Confirm, or say if sharing outward (to friends) was meant.

---

## Reference links

- Good News Daily repo: https://github.com/pacificplumbing1234-netizen/good-news-daily
- Emil Kowalski skills: https://github.com/emilkowalski/skills
- Funcheap recently added feed: https://feeds.feedburner.com/funcheapsf_recent_added_events
- Funcheap East Bay calendar: https://sf.funcheap.com/events/east-bay/
- Oakland First Fridays 2026 schedule (Funcheap listing): https://sf.funcheap.com/oakland-first-fridays-street-festival-89/
- Nosh new restaurants list: https://www.berkeleyside.org/nosh/new-restaurants
- Open-Meteo terms: https://open-meteo.com/en/terms
- Nominatim usage policy: https://operations.osmfoundation.org/policies/nominatim/
- Overpass API usage policy: https://wiki.openstreetmap.org/wiki/Overpass_API
- Google Maps Platform pricing categories: https://developers.google.com/maps/billing-and-pricing/pricing-categories
- Eventbrite search API shutdown: https://groups.google.com/g/eventbrite-api/c/FT2MsDswdrA
- Yelp API access and pricing: https://supergood.ai/api-report-card/yelp
- Bay Area bridge toll schedule: https://mtc.ca.gov/about-mtc/authorities/bay-area-toll-authority/2026-toll-increase-high-occupancy-vehicle-hov-policy-updates
- Supabase Data API grants change: https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically
- Supabase free plan pausing: https://supabase.com/docs/guides/platform/free-plan-pausing
- Vercel commit author and deploy blocking: https://vercel.com/kb/guide/why-aren-t-commits-triggering-deployments-on-vercel

## Coming back (built 2026-12-11)

Four small things from the audit of sold apps: jar night (one evening a week to pick, in the shared calendar), a shared saved list the jar leans toward, a soft "your turn to pick" with a text that carries the plan, and one optional line about a date the morning after. The rules for each are in CLAUDE.md under "Coming back".

## Photos (built 2026-12-11)

One or many photos on a date, a row of them under the date, and all of them together under "Photos" in Our dates. Kept on the phones, shared privately between linked ones. The rules are in CLAUDE.md under "Photos".
