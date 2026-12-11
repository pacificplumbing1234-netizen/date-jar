# Opening hours pass, 2026-12-11

Why: the card audit (`card-audit-and-stacking.md`, section 3) found the catalog had no opening hours, so the picker could offer a bakery that shut at 3pm for tonight. Stacked dates need hours too.

## How the hours were collected

- Each place's own official page (`url` in `data/spots`) was opened once, plus at most one more page on the same site. No third party site, map service, search engine or cache.
- A page that refused or failed was left alone, with one later retry for pages the fetch tool had rate limited (not the site).
- Hours were taken only where the page states them. A page that lists some days only has its other days recorded as closed, which errs on the safe side.
- Seasonal rows carry an `until` date. After it the hours count as not known again, so they cannot go stale silently.
- Holiday closures the page announced are in `closed`.
- The Tilden merry-go-round and steam train hours come from the park district's "Tilden Attractions" sheet for November and December 2026, linked from the merry-go-round page.

## Result

112 active places. 14 were not looked up because their kind runs on a schedule of shows or sailings (theater, comedy, live music, dance, ferries).

| Outcome | Places |
| --- | --- |
| Hours recorded (`hours`) | 71 |
| No walk-in hours at all (`noFixedHours`): by reservation, class, event or appointment | 6 |
| Not clear on the official page | 17 |
| Page could not be read | 4 |

The 21 without hours keep being offered as before, and their card now says "Not confirmed: opening hours."

### Not clear on the official page

- `angel-island-state-park`: the page gives two different opening times.
- `crissy-field`, `middle-harbor-shoreline-park`, `morcom-rose-garden`, `lake-chabot-marina`, `bay-bridge-trail`, `serotonin-scoops-berkeley`: no hours on the page.
- `joaquin-miller-park`: hours are only in a linked PDF that was not read.
- `marin-headlands`: the park's hours page does not name Hawk Hill or Battery Spencer.
- `alvarado-park-wildcat-canyon`: the page gives a lot gate and park hours, none for Alvarado Park itself.
- `walden-pond-books-oakland`: only phone order hours.
- `spirits-alley-alameda`, `jack-london-square-oakland`: districts, each venue keeps its own hours.
- `donkey-and-goat-berkeley`: the page is a preview of a design that is not live.
- `oakland-ice-center`: session times are only in a booking app.
- `pizzaiolo-oakland-temescal`: the page looks years out of date.
- `little-star-solano-albany`: the hours are on a different site from the catalog's `url`.

### Page could not be read

- `musee-mecanique-sf` (empty page), `pegasus-books-downtown-berkeley` (expired certificate), `church-of-8-wheels-sf` (connection refused), `california-canoe-and-kayak` (connection dropped twice).

## Things to recheck

- Hours that run out: `redwood-regional-park`, `point-pinole-regional-shoreline`, `briones-regional-park`, `coyote-hills-regional-park` (Dec 31), the two Tilden rides (Dec 20), `sather-tower-campanile-berkeley` (Jan 3, new hours after), `sibley-volcanic-regional-preserve` and `lake-merritt-boating-center` (Feb 28), `regional-parks-botanic-garden` (May 31).
- `lucky-strike-alameda` posts its hours week by week.
- `lois-the-pie-queen-oakland`: the page footer says 2021. The hours were taken as stated.
- `chix-oakland`: the dated notice (Friday to Sunday, 10am to 3pm) was used over an older line that says seven days a week.
- `camron-stanford-house-oakland`: open by appointment only, so it is now marked as needing a booking.

## How the app uses them

- `lib/picker/hours.ts` turns a place's hours into the stretches it is open on a given day (sunrise and sunset are worked out for that day).
- `candidates.ts` skips a place on a closed day and fits the visit inside one open stretch: a meal needs an hour before closing, anything else up to an hour and a half, and a sunset spot has to stay open past the sunset itself. That is why Mount Diablo and Mount Tamalpais, whose gates close at sunset, are no longer offered as sunset spots.
- The card says the hours when they shape the plan ("Open until 8:45pm"): food and drink, or anything closing within four hours. The details sheet always shows them, with the page's caveat.
