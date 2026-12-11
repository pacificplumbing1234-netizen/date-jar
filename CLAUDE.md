# Date Jar

A date night picker for two. Phone-first web app: set when, how long, how far, inside or outside, vibe and budget (or nothing), tap **Surprise us**, get one real local idea that fits the weather. Full spec and milestones: [PLAN.md](PLAN.md). Read it before changing behavior. Built on the skeleton of Good News Daily (`pacificplumbing1234-netizen/good-news-daily`).

Live: https://date-jar-chi.vercel.app (Vercel, Git integration on `main`). Repo: https://github.com/pacificplumbing1234-netizen/date-jar

@AGENTS.md

## Commands

- `npm run dev` : run the site locally
- `npm test` : picker tests against the real catalog (fixed dates, placeholder start point)
- `npm run validate` : every data file against its schema, plus house rules. CI runs it on every push.
- `npm run geocode` : fill missing coordinates from OpenStreetMap (one request a second, cached in `data/geocache.json`). Run after adding spots or rules.
- `npm run collect` : fetch the event feeds into `data/inbox/` (no model calls)
- `npm run pipeline` : turn the inbox into `data/events.json` (needs `ANTHROPIC_API_KEY`; without it, listings wait in the inbox). `-- --dry` writes nothing. Its last step is `npm run enrich`.
- `npm run enrich` : read the pages of events still missing a time, a price or an address, and look again at ones about to happen (no model calls, so no cost)
- `npm run feeds:check` : test every source, write `data/feeds-health.json`
- `npm run typecheck`, `npm run lint`, `npm run build`

Local keys go in `.env.local` (git-ignored). In GitHub they are Actions secrets.

## How it fits together

- `data/` is the catalog and is public: `kinds.json` (48 kinds of date), `spots/*.json` (evergreen places), `recurring.json` and `annual.json` (hand-made rules), `events.json` (dated events from feeds), `places.json` (zone centroids), `venues.json`, `hidden.json`.
- `lib/schema.ts` is the single source of truth for the data shapes. Types are inferred from the zod schemas.
- `lib/picker/` is the engine and runs on the phone: `candidates.ts` (hard filters: day, time, closed, never, done recently), `pick.ts` (chosen filters, loosening order, Surprise us, Show me 3), `score.ts` (the score and the reason line), `weather.ts` (Open-Meteo), `geo.ts` (distance, drive time, bridge), `links.ts` (Maps link, calendar file), `hours.ts` (opening hours), `pair.ts` (stacked dates: what can be added to an idea, grouped into slots such as "Dinner before", "Dessert after" and "Something after", which is a second thing to do drawn from the other ideas that fit), `agenda.ts` (What's on: every dated thing in the next 7 or 30 days, with no distance or budget filter, and `AGENDA_TYPES`, the few plain types the list can be narrowed to; every kind must be named in one).
- `components/` is the UI. `App.tsx` shows a plain first frame, then `Picker.tsx` takes over in the browser because it reads the phone's saved state. Three tabs along the bottom (`TabBar.tsx`): the jar, What's on (`AgendaView.tsx`, a row opens the details sheet with Lock it in) and Our dates (`DatesView.tsx`). The bar fades out while an idea is on screen, because the reroll and lock-in bar sits in the same place.
- `lib/storage.ts` keeps settings, the home point, dates and the never list in the phone's localStorage. That is the whole story for one phone, and the cache for two linked ones.
- `lib/jar/` links two phones into one shared jar (dates, the never list, how the two decide). `doc.ts` is the rules, pure and shared by phone and server: every change is a named operation (`applyOp`). `useJar.ts` is the phone's side: a change is applied at once, queued in `datejar:outbox`, sent when there is a connection, and news is fetched on open, on return to the front and every 25 seconds. `server.ts` and `store.ts` are the server's side behind one address, `POST /api/jar`. `feed.ts` builds the shared calendar served at `/api/cal/<token>.ics`. Tests: `lib/jar/jar.test.ts`.
- Linking is switched on only when the deployment has a database: `DATABASE_URL` (Neon Postgres, connected through the Vercel Marketplace). Blake connected one on 2026-12-11 (Neon free plan, production and preview share it), so linking is on in production. Without it the Settings section is hidden and `/api/jar` answers 503. For a local run put `JAR_STORE=memory` in `.env.local` (jars then live in the server process and vanish when it stops). The page is static, so the flag is read at build time: rebuild after changing either.
- `pipeline/` reads 11 event sources: Funcheap, a visitor bureau feed, and nine organizers' own calendars (`ics.ts` reads iCalendar). It runs in GitHub Actions: `collect.yml` every 2 hours, `daily.yml` about 4am Pacific. Vercel redeploys on push; commits that only touch `data/inbox/` skip the build (`vercel.json` + `scripts/skip-build.mjs`).
- To hide something: add its id or URL to `data/hidden.json` and commit.

## House rules

- **Never write the home address, home coordinates, names, history, ratings or photos into any file in this repo**: not data, tests, fixtures, logs, commit messages or docs. Tests and local runs use `PLACEHOLDER_START` in `lib/picker/geo.ts` (a public square in downtown Oakland). The repo is public.
- Never use em dashes or en dashes in UI copy, prompts, generated text, data or docs. Use commas, periods, or parentheses. `npm run validate` checks the data files.
- Facts from the source only. Never invent hours, prices, addresses or dates. Missing means null, and the card says to check the listing. Every spot needs a URL that was actually opened.
- Opening hours (`hours` on a spot) come from the official page only, and "not known" is a real answer: the card then says "Not confirmed: opening hours". Seasonal hours carry an `until` date. The picker only offers a place while it is open (`lib/picker/hours.ts`). The record of the first pass is `docs/research/opening-hours-2026-12.md`.
- A food place carries one `cuisineFamily` (`CUISINE_FAMILIES` in `lib/schema.ts`), read off its own `cuisine` wording, so "food we love" and "food we skip" in Settings can reach it. Leave it out when the cuisine is not known.
- A past event is a ruined night: anything without a parseable date is dropped, past items are pruned, every card links to its listing.
- What is on comes from official feeds and calendar exports only (RSS, Atom, iCalendar). robots.txt is read before every fetch (`pipeline/robots.ts`). Never work around a block.
- One exception to feeds only, which Blake allowed on 2026-12-11: an event's own page (the one its card links to) is read for what the feed left out (`pipeline/enrich.ts`, `pipeline/pagefacts.ts`, log in `data/pages.json`). He then asked that everything the page states be used, so cards have as few gaps as possible: the time, the price, the venue and its street address, a map point when the page publishes one, whether tickets are being sold, and whether it is still on (a cancelled, postponed, online-only or sold-out event is taken off the list).
- The limits on that: only the page's structured event data and a plainly labelled line ("Time: 8:00 PM", "Price: $25") are used, and a price label is only believed inside the event's own details block, not in a sidebar. Nothing the feed gave is overwritten. A page that robots.txt refuses is never read. At most two looks per event (when first listed, and once in the two days before it happens), one request a second to any one site, and hand-added events are left alone. Do not widen this to crawling a site for events.
- An event gets an exact map point two ways, never by geocoding on a schedule: its page publishes one, or its venue is a place the catalog already has (a spot or a venue, matched by name: the same name, or the event's shorter form of the catalog's fuller one). With a real point the zone becomes the nearest known place, the drive time is real, and stacking can offer a walk.
- The best small things have no feed. They come in by hand, each read from its official page: a place in `data/spots/`, a rule in `data/recurring.json` or `data/annual.json`, or a dated event in `data/events.json` with an id that starts with `hand-` (the daily run keeps those). Check before adding: on 2026-12-11 nearly half the candidates turned out closed, unbookable or without dates.
- Never geocode events on a schedule (Nominatim policy). Events get a zone from `places.json`.
- The bar is a very premium, polished feel (Blake, 2026-12-10). Judge every UI change against it: fewer things, each done with care.
- Colors (Blake, 2026-12-11): a plum night sky with blush text, a blend of the "Dusk" and "Candlelight" mockups he picked. The glow has two moods that cross-fade (`.shell` in `app/globals.css`, `data-mood` in `Picker.tsx`): dusk (rose and gold) while the question is open, candlelight (redder, from above) once an idea is on screen or a plan is locked in. The main button is blush. Icons come from `node scripts/make-icons.mjs`.
- UI work follows the Emil Kowalski skills (`emil-design-eng`, `apple-design`, `mobile-native`, `review-animations`, `pick-ui-library`). Install with `npx skills@latest add emilkowalski/skills`. Drawer is Base UI Drawer and toasts are Sonner, per `pick-ui-library`.
- Linked phones (Blake, 2026-12-11). No account and no password: one phone shows a 6-character code (good for 24 hours, one use), the other types it in Settings. The code is typed inside the app on purpose: on an iPhone a link from Messages opens Safari, whose storage is separate from the app on the home screen. A phone proves itself with the jar's id and its own random key, sent in the request body, never in an address. The server keeps only a hash of the key and a short hash of the caller's address for rate limits. The home point is never sent.
- Two ways to decide, chosen in Settings by either one: "Either of us" (a lock-in is a plan on both phones) or "We both say yes" (a lock-in is sent to the other phone as a question; yes makes it a plan, no tells the asker). An entry carries `ask: "waiting" | "declined"` until it is a plan, and only a plan (`isPlan`) counts for the picker, the home screen, ratings and the calendar. An answer cannot be changed.
- A jar holds two phones. A third that joins (a new phone) takes the place of the one that did not send the invite.
- Stacking (Blake, 2026-12-11: it has to be seen and asked, not hinted). Once an idea is on screen the card asks "Add to this date?" (`components/AddOn.tsx`): chips for the slots that really fit, one option under them, and "Show another" with no limit, because an add-on is a choice and not a draw. Plan a date opens with "What kind of date" (`Filters.stack`: one thing, with food, two things to do); with food or two, only ideas that have one are drawn and they arrive with it added.
- A second thing to do is only offered when both stops have a time to plan around: no unknown starts, no unknown hours, no venues whose shows change nightly, never the first stop's own venue, and a sunset spot only when the visit takes in the sunset.
- A feed event is placed by zone. In a neighborhood-sized zone it can be offered food or a second stop nearby, always by car and always "about" so many minutes. In a zone too big to mean anything (`WIDE_ZONES` in `candidates.ts`: whole cities) it is offered nothing.
- Weather (Blake asked for a check against Oakland, 2026-12-11): Open-Meteo is asked for the National Blend of Models first (within a degree of the National Weather Service hour by hour) and the GFS run for days past its reach. The strip shows a day by its high and an evening by the evening, and says Rain and Sunset with capitals.
- Blake works from his phone. Keep messages to him short.

## Decisions made on day 1 (2026-12-10)

- Defaults taken from PLAN.md section 15: name "Date Jar", public repo, one reroll each, $60 usual budget, Easy distance, San Francisco included with toll ($8.50, $9 from Jan 1, 2027) and parking ($20) in the estimate.
- **Kind draw weight.** PLAN.md section 8 says a kind's odds are the sum of its candidates' scores, which works out the same as drawing a single idea by score and lets a kind with many spots crowd out the rest (the opposite of section 3's intent). `drawSurprise` sums only a kind's three best scores.
- **Rules are expanded on the phone**, not in the pipeline: `recurringOccursOn` and `annualRunsOn` in `candidates.ts`. The pipeline only records `confirmedDates` when a listing matches a rule's `confirmPattern`. Unconfirmed recurring dates say "check before you go". Annual rules are offered only while `nextDates` (from the official page) is on.
- **No start time on the listing** (most Funcheap feed items, some rules): the idea is offered in the part of the day that kind usually happens and flagged "check the listing for times". Only an end time the listing gave is ever shown.
- **Unknown price**: the card says "Usually about $X to $Y, check the listing" using the kind's typical cost. Budget filtering uses the same figure.
- **Budget test**: the middle of the estimate must fit the budget. "Free" means the low end is zero (a picnic can be free).
- Farmers markets and Chabot's telescope nights are recurring rules, not spots, because they have exact days and hours.
- Oakland First Fridays is `paused`: its official page says the next event is TBD after two cancellations.
- Daylight: outdoor kinds with no evening tag need their visit time plus 30 minutes of daylight left. Sunset spots need arrival 30 minutes before sunset. "Tonight" starts an hour before sunset in winter.
- History, ratings and the never list work now, on one phone (localStorage). Both phones share them at milestone 6. The match boost (+0.8) waits for Swipe together (milestone 7).
- Seed research used web fetches that many venue sites refused (403, 429), so some kinds are thin. `npm run validate` prints which kinds have no spot yet.
- `mobile-native` was not installed on this machine when the UI was built (the other Emil skills were). Install the full set before the next UI pass.
