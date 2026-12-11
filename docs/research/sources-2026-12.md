# Where the ideas come from: an audit, and new sources

Written 2026-12-11. Blake asked where events, seasonal things and activities come from, and for more reliable sources that keep the app varied and local without turning it into a listings site. "Diamonds in the rough" was the brief.

## 1. What fed the app before today

| Kind of idea | Where it came from | How fresh |
| --- | --- | --- |
| Places (113) | Researched by hand, each from a page that was opened | Checked Dec 10 and 11 |
| Recurring things (23) and annual things (23) | Hand-made rules, each from an official page | Checked Dec 10 |
| At-home dates (4 kinds) | Written by hand | Fixed |
| Dated events | One feed: Funcheap's "recently added" | Never reached the app |

So everything on a card was hand-picked. The events side existed but had delivered nothing.

### What was wrong with the events side

1. **No key, so no events.** The daily job needs an Anthropic API key to judge and tag listings. No `ANTHROPIC_API_KEY` secret is set in the repository (and no local key), so every listing waits in the inbox. `data/events.json` has held zero events since day one. Only Blake can add the key.
2. **One source.** Funcheap gives ten items a fetch, Bay wide, much of it San Francisco. Its "East Bay" region feed was tested and returns the same ten items.
3. **The schedule barely ran.** The collector is set for every two hours. In its first 23 hours it ran once on schedule, and the daily job had not run at all. GitHub delays or drops scheduled runs on new, quiet repositories. Worth watching: if it stays this sparse the collector needs another trigger.
4. **robots.txt was not checked.** The house rule says to respect it, and the code did not read it. Fixed today (`pipeline/robots.ts`, read before every fetch).

## 2. How new sources were found and judged

121 local organizers and publishers were tested, each the same way: read its robots.txt, open its events page once, look for a feed it advertises (an RSS or Atom feed, or an iCalendar export), then fetch up to three of those. The app's own User-Agent, one host at a time, nothing fetched that robots.txt disallows, and no retry when a site refused.

A source was added only if all of these held:

- **A real feed.** A page that has to be scraped is out, however good the events are.
- **The organizer's own words**, or a visitor bureau that organizers submit to. Not a site that rewrites other listings.
- **A date on every item**, and ideally a time and a place.
- **Something a couple would do**, after filtering. A feed that is 90% story times costs more to sort than it gives.
- **Not already covered** by a better source.

## 3. Added today (10)

All are live in `pipeline/sources.ts`. The first collection brought 135 listings (18 of them from Chabot, see section 4), which grouped into 99 distinct events waiting to be judged.

| Source | What it gives | Why it earns a place |
| --- | --- | --- |
| Oakland Art Murmur | Gallery openings, artist talks, art walks | The gallery association's own calendar, with each gallery's address. The "gallery opening" and "art walk" kinds had nothing before. |
| BAMPFA | Film screenings and gallery events | The archive's own calendar, exact times. Capped to two weeks so films do not crowd out everything else. |
| UC Berkeley, performing arts | Concerts, dance, theater on campus | Includes the free noon concerts and student showcases that no listing site carries. |
| UC Berkeley, lectures | Public talks | Department seminars are dropped. Thin over winter break, fuller from January. |
| UC Botanical Garden | Walks, workshops, seasonal events | The garden's own calendar. |
| Ruth Bancroft Garden | Evening lights, tours, classes | A dry garden in Walnut Creek, small and unusual. |
| Oakland Asian Cultural Center | Performances, demonstrations, festivals | A small calendar. First fetch: a live demonstration of Korean brewing. |
| Bike East Bay | Group rides, community bike events | Classes and volunteer shifts are filtered out. First fetch: a holiday light ride. |
| Point Richmond | The neighborhood's own calendar | Movies on the SS Red Oak Victory, music in small halls. The clearest "diamond in the rough" source found. |
| Visit Oakland | What is on today and tomorrow | The visitor bureau's calendar, which organizers submit to. Broad, so the tagger does the sorting. No clock times in the feed. |

Funcheap stays as the wide net. Where it and an organizer list the same event, the organizer's listing now wins (`originality` in `sources.ts`).

## 4. Tested and not added

**No feed at all (the site works, but publishes no feed or calendar export):** Ashkenaz, The UC Theatre, The New Parkway, Ivy Room, The Back Room, California Jazz Conservatory, Piedmont Piano Company, Comedy Oakland, Yoshi's, Aurora Theatre, Shotgun Players, Oakland Theater Project, Oakland Symphony, Berkeley Symphony, Off the Grid, East Bay Booksellers, Jack London Square, Downtown Berkeley, Fourth Street, Rockridge, Montclair Village, the Exploratorium, California Academy of Sciences, Oakland Zoo, East Bay Regional Park District's calendar, Save Mount Diablo, Oakland Heritage Alliance, Berkeley Path Wanderers, The Crucible, Berkeley Art Center, Kala, KPFA, Berkeley Public Library, the cities of Berkeley, Oakland and Albany, Sierra Club, Shawl-Anderson, Rialto Cinemas, Orinda Theatre, and others. Many of these are exactly the gems Blake means. The way in is a hand-made rule, not a feed (section 5).

**Chabot Space and Science Center: passed here, refused there.** Its calendar export is good (telescope nights, a Geminids meteor watch party) and it answered this computer. But the collector runs on GitHub's servers, and Chabot answers those with HTTP 403. A refusal is not worked around, so the source is written down in `sources.ts` and switched off. Its free telescope viewings are already recurring rules.

**Refused us (left alone):** Oakland Museum of California, Freight and Salvage, La Pena, Lesher Center, Mrs. Dalloway's, USS Hornet's calendar (HTTP 403), Moe's Books (429).

**A feed, but of articles, not dated events:** KQED Arts, East Bay Express, Eater SF, Bay Nature, Richmondside, Alameda Post, The Marsh, Greenbelt Alliance, Lake Merritt Institute. Useful later for restaurant openings (milestone 8), not for the events run.

**A real events feed, but not worth it:**

- Oakland Public Library (1,586 items) and Alameda County Library (1,201): mostly children's programs, and no dates in the feed. Possible later with an adults-only filter.
- Drake's (three taprooms): two of the three are outside our area, the times are labelled UTC but look local, and the descriptions are page junk. Not reliable enough.
- City of El Cerrito: mostly meetings.
- Children's Fairyland: children's programs. The adult nights are already a place in the catalog.
- Funcheap's East Bay region feed: identical to the main feed.

**Dead or dormant feeds:** Nerd Nite East Bay (last post April 2025), Eastbay Astronomical Society (2018), Thee Stork Club (2024), Temescal district (2024), Solano Avenue (2022), Oakland Central (2025).

## 5. The gems with no feed

Feeds bring volume and freshness. They do not bring the best small things, because the best small things are run by people who do not publish feeds. For those, the app already has the right tool: a hand-made recurring or annual rule, read once from the official page and rechecked every quarter.

Worth a research pass next (each needs its official page opened, as every rule does):

- Walks with a guide: Oakland Heritage Alliance walking tours, Berkeley Path Wanderers, Oakland Urban Paths (monthly), Golden Gate Bird Alliance bird walks.
- Small-room music: Jazz at the Chimes, Piedmont Piano Company concerts, California Jazz Conservatory, The Back Room.
- Makers: open houses and one-night classes at The Crucible.
- Park district naturalist programs.

### What a first pass found (2026-12-11)

Each one was looked up on its own official page. Nearly half did not survive the check, which is the point of checking.

**Added:**

- Six music rooms, as places of a new kind, "Live music": Piedmont Piano Company, The Back Room, The Sound Room, Yoshi's, Ivy Room, The UC Theatre. Their shows are dated, so the card says "Not confirmed: what is on that night" and links the calendar.
- Victory Point Cafe, a board game cafe in Berkeley, with its real hours and its $8 game fee (new kind, "Board game cafe").
- Tilden Little Farm and Nature Area, free. Its page says feeding the animals is no longer allowed, so the tip says so.
- Free lawn bowling lessons at Berkeley Lawn Bowling Club, Sundays 10 to 12 (a recurring rule).
- At the Regional Parks Botanic Garden, from the park district's own sheet: free docent tours (Saturday 2pm, Sunday 11am and 2pm) and the free Wayne Roderick Lectures (Saturdays 10 to 12, November through February).
- Five Berkeley Path Wanderers walks, Dec 13 to Jan 23, as dated events added by hand (new kind, "Guided walk"). Their site has no feed and its robots.txt disallows the calendar and JSON views, so the walks cannot be collected automatically. Their page needs reading again each month.

**Checked and not added:**

- The Crucible: temporarily closed, all events cancelled (board message of Oct 30, 2026).
- Gondola Servizio on Lake Merritt: the site says bookings are closed.
- Cal Sailing Club's free Open House sails: real, but the 2026 dates have passed. The page says to check back in January for 2027 dates.
- Oakland Heritage Alliance: tours are one-off and dated, and none is listed after Dec 10.
- Oakland Urban Paths: walks are announced one at a time, and none is listed now.
- Golden Gate Bird Alliance: field trips need advance registration and the page gives no fixed East Bay pattern.
- Friends of Sausal Creek: "monthly tours" with no dates given.
- Jazz at the Chimes: no such series on the Chapel of the Chimes pages read.
- California Jazz Conservatory: its address now redirects to another site, which could not be read.
- Thee Stork Club: no street address on the pages read.
- Berkeley Historical Society: its site was serving unrelated content. Oakland Lawn Bowling Club and the city's walking tours page could not be reached.

**Events added by hand** carry ids that start with `hand-` in `data/events.json`. The daily run keeps them and prunes them once they are past, like any other event.

## 6. What changed in the code

- `pipeline/ics.ts`: reads iCalendar exports. Pacific, UTC and floating times are handled. An entry in a zone it cannot place is skipped.
- `pipeline/robots.ts`: robots.txt is read before every fetch, once per host per run.
- `pipeline/sources.ts`: a source can now say its format, where its dates come from, where its events are when a listing does not say, which categories to keep or drop, and how far ahead to look.
- `pipeline/run.ts`: a listing can carry its own date and clock time (which beat anything the model reads from text), and the organizer's listing is the one credited.
- `pipeline/collect.ts`: calendars are read twice a day, not every two hours. They change slowly and some are large.
- `pipeline/prompts/tag.md`: says what the new sources bring (film, openings, walks, rides) and what to refuse (meetings, class series, an exhibit listed day after day).

## 7. Cost

The tagger (Claude Haiku) judges about 25 listings a call. The first run has 99 events, then roughly 20 to 40 new ones a day. That is cents a day, inside the $5 a month the plan allows.

## 8. The first run (2026-12-11)

Blake added the key and the daily job ran on GitHub: 100 new events judged, 58 kept, 17 turned down, 25 left for the next run, about 2 cents.

What it showed, and what was fixed the same day:

- **A lookalike place name.** "Civic Center Plaza, Richmond" was placed at San Francisco's Civic Center. An address that names its city now settles the city (`locateListing` in `pipeline/locate.ts`), and a one-place source lands on its own zone.
- **A batch that failed twice.** The model's reply was cut off, which the SDK reports as a JSON error before the stop reason can be read. A cut-off reply now halves the batch and retries, the same as running out of tokens.
- **Two listings that are not events:** a kit pickup and a garden's ordinary hours. Both are in `data/hidden.json`, and the tagger's instructions now refuse both kinds.
- **"One time only" was a claim nobody could make** from a feed that lists one date. The card now says "The only date listed".

## 9. Times and prices from the event's own page (2026-12-11)

Blake saw cards with no time and a guessed price beside listings that stated both. The cause: the feeds leave them out. Visit Oakland's feed carries a date and a blurb, Funcheap's a title, and neither a time or a price. 20 of 76 events had no time and 58 had no price.

He allowed one exception to "feeds only": read each event's own page, once, for those two facts. Every source's robots.txt allows our reader on its event pages (checked that day). What is read:

- The page's structured event data (schema.org JSON-LD): start, end, ticket offers. Funcheap, Ruth Bancroft Garden, Oakland Art Murmur, BAMPFA, Point Richmond and Bike East Bay publish it.
- A plainly labelled line. Visit Oakland's pages say "Time: 8:00 PM" and "Price: $25" in a fixed place.

First run: 63 pages read, 19 events gained a time (2 still have none) and 15 gained a price (43 still have none). The 43 are pages that do not state a price at all (BAMPFA films, campus recitals, bike rides, markets), so those cards still say "check the listing". No model is involved, so the step costs nothing.

### Everything the page states (later the same day)

Blake asked for as few gaps as possible, so the same read now also takes:

- **Where it is.** The venue name, the street address, and a map point when the page publishes a precise one (Visit Oakland does for every listing). A point rounded to a whole number, or outside the Bay Area, is treated as a mistake on the page.
- **Whether it is still on.** A page that says cancelled, postponed, online only or sold out takes the event off the list.
- **Tickets.** If tickets are being sold or a sign-up is asked for, the card says to get them ahead. "Few tickets left" and the catch on a free event ("Free with registration") are kept in the page's words.
- **A second look** in the two days before an event, which is when a cancellation or a sell-out shows up.

An event whose venue is already in the catalog (a film at BAMPFA, a class at a garden) is placed at that venue's own point without reading anything.

Result on 75 events: 74 have a venue, 54 a street address, and 43 an exact map point (from 0). Still open: 43 events whose pages state no price, and campus events whose pages cannot be read without running their scripts.

## 10. What Blake has to do

Done on 2026-12-11: the key is set as the repository secret `ANTHROPIC_API_KEY`. Nothing else is needed for the daily run.
