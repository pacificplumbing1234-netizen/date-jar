# Opening a city: what five cities taught, and what to change

Blake, 2026-12-14, after San Francisco opened: "do a review of how we can add new cities even more accurately, efficiently, maximizing quality. identify process improvements, use best practices."

This is the evidence from Livermore, Petaluma, Chico, Redding and San Francisco (December 2026), what it says about the process in `docs/new-area.md`, and the changes ranked by what they would buy. Nothing here is built yet unless it says so.

## What the evidence says

**Accuracy is good and the errors are predictable.** First fact-check rounds: Livermore about one entry in seven wrong; Petaluma 213 of 225 facts confirmed; Chico 194 of 204; Redding 219 of 226; San Francisco 206 of 218 (3 of 51 entries wrong). Almost every wrong fact is a time: holiday hours, a one-off schedule change (a walking tour starting later on one Sunday), a seasonal date carried from an older read, a closing time restated in a tip. Addresses, prices and kinds are almost never wrong. So the checking effort should go where the errors are: hours and dates.

**Most research effort is spent on places that are then left out.** San Francisco's researchers wrote about 480 entries and recorded 354 left out: no official site 87, unverifiable 81, refused 68, not for a date 35, closed 32, chain 22, duplicate 20, no address 9. Each of those cost reading time. Most of the dead ends (parked domains, refusals, chains, closed places, second rooms) can be found by a script in seconds before anyone reads a page.

**The cost is mostly reading.** San Francisco used 11 researchers and one checker, about 4.5 million tokens and roughly 50 minutes of wall time each, in parallel. Earlier cities used six. The same official pages (the National Park Service hours page, Rec and Park's garden page) were fetched by several researchers.

**Parallel researchers collide.** Three San Francisco researchers reported the shared browser switching tabs under them. Two researchers wrote second rooms of the same bakery and restaurant. Geocoding and the researchers' files could not safely run at the same time (now fixed with `--zones-only` and `--spots-only`).

**Rules that live only in prose get broken.** In San Francisco: robots.txt groups naming Claude-User were not checked by the scripts researchers used, so pages that refuse AI readers (the Chronicle, SFGate, Eater) were read before a researcher noticed; four `sourceUrl`s were pages never opened; a few values were worked out rather than read (a one-way trail length doubled, "open 8 to 5" read as daily, "11:30 PM" read as morning). Each was caught, but by luck or by the checker, not by a gate.

**Maps need checking.** About one place in twenty needed a better search, and two fallbacks landed wrong (an address on Pier 30 found Pier 45; Grace Cathedral's address found another hill).

**Tests that read live data break as the data moves.** Twice this week a picker test failed because the daily run pruned the past events a fixed test week relied on.

## What to change, ranked

### 1. Candidates first, probed by a script (efficiency, biggest win)

Split research into two stages. First, one pass builds the area's candidate list from the press and the directories: name, town, own website, where it was found, which slice it belongs to. Then a script (`area:candidates`, to build) probes every candidate's site before any researcher sees it: does it answer, is the domain parked or sold, does robots.txt allow our app and Claude-User, is the name a chain, is it a second room of a place already listed, does a page carry schema.org opening hours. Only live, allowed, unique candidates go to researchers, already split by slice. Expected effect: most of the 354 dead ends never cost a read, and no two researchers can take the same place.

### 2. Two independent reads of every opening time (accuracy, where the errors are)

Most restaurant and venue sites publish their hours twice: in the text and in structured data (schema.org `openingHoursSpecification`, which Squarespace, Toast, Tock and most site builders write). A script can read the structured hours for every place and compare them with what the researcher wrote; any difference is listed for a person before the fact check. This is the standard "two independent annotators" practice, done for free on the one field that goes wrong. The printed text stays the authority; structured data is only the second reader.

### 3. Turn the prose rules into gates (accuracy and trust)

Add to `data:check`, so a researcher cannot finish with them broken:
- every `url` and `sourceUrl` allows both the app and Claude-User in robots.txt (one cached robots read per site);
- every `url` and `sourceUrl` was actually opened: researchers fetch through one shared helper that logs each page (address, time, a hash of the text) to `.cache/`, and the check looks the address up in that log;
- a value marked as worked out (`derived`) is refused unless the brief allows that kind (a stated one-way distance doubled for an out-and-back, say).

### 4. Watch pages for change, not just for answering (freshness)

The monthly link check only asks whether a page answers. Keep the text hash from the fetch log and ask, each month, whether the hours section of each page changed. A changed page goes on a short list to be read again; an unchanged one is very likely still right. Before the winter holidays and before summer, a targeted pass reads only the pages of places that list holiday or seasonal hours. Together these replace "read every place again within a year" with "read again what changed".

### 5. Fact-check by slice, and stop early (accuracy per researcher)

The 51-entry random sample measures the area. Draw it stratified by file (a few entries from every researcher's file) so a weak slice shows up in the first round, and use a sequential rule: if the first 20 entries of a slice hold two wrong, stop and send that slice back before checking further. Keep the area-wide bound as the opening gate.

### 6. One shared fetcher, one browser each (efficiency and fewer collisions)

Researchers fetch through one shared helper that caches pages for the day, spaces requests to any one site across all researchers, checks both robots groups, and writes the fetch log of item 3. Script-drawn pages that need a browser are put on a list and read in one pass at the end, by one agent with its own browser, instead of every researcher sharing one.

### 7. One command for "ready to open" (process)

`npm run area:ready -- <id>` runs, in order: validate, the map sanity check (each point against its neighborhood and town, which was done by hand in San Francisco), links, the audit, the fact-check status, the neighbor draw measurement (also done by hand in San Francisco: at "up to an hour" the East Bay drew the city about a third of the time), and a scripted phone check of the area's page (a draw, What's on, the city sheet, Settings). It prints one list of what blocks opening.

### 8. Decisions only Blake can make (quality)

- **The rating key.** The Google Places check (`docs/new-area.md`, "The rating key") is the only objective quality bar we have. Today the press stands in for it: 212 of San Francisco's 255 food places were named by a guide or paper. With the key, every food place is held to 4.3 from 50 reviews automatically, and a closed place is caught within a month.
- **More food families.** Fifty of San Francisco's places to eat (Mexican, Burmese, seafood, Indian, German and others) have no family, so "food we love" and "food we skip" cannot reach them; the same is true in every area. Adding "Mexican and Latin American", "Seafood", "Indian and South Asian" and "Southeast Asian" would close most of the gap.

### 9. Smaller things

- `area:briefs` takes `--slug` for every slice (San Francisco's split culture and outdoors briefs were renamed by hand).
- Picker tests read a frozen copy of the catalog (a fixture), not the live files the daily run changes.
- Record the year of a press pick (`pickedYear`) so the audit can prefer picks from the last five years for restaurants.
- City requests from the app (`city_request`) decide which city is next.

## Already done in this pass (2026-12-14)

- Researchers and the fact checker are told which robots.txt groups apply to them (Claude-User), in `docs/briefs/rules.md` and `docs/briefs/factcheck.md`.
- `geocode` waits and retries when OpenStreetMap is busy, and can leave researchers' files alone.
- `events:discover` no longer tries a calendar's second address when robots.txt refuses the first.
- A dead link no longer counts against an area once its entry is taken out.
- Neighbors are measured and weighted (`AWAY_WEIGHT`), and a feed can serve two areas (`alsoFor`).

## Lathrop, the same day

Lathrop (opened 2026-12-14, eight researchers and a top-up) bore the review out and added three lessons:

- **Search is a shared, limited budget.** Four of the eight researchers ran out of web searches partway and said their slices were thinner for it (Lathrop and Manteca food came in at 9 places). Candidates first (item 1) spends searches once, in one place, instead of eight times over.
- **A guessed address can be someone else.** One feed added from a guessed domain belonged to a theater in Pennsylvania. Feeds now get their homepage title and town checked before they are kept (`docs/new-area.md`, step 3); `events:discover` could check that a feed's first events lie inside the area's box.
- **Where the local press refuses AI readers, the press gate cannot work.** The Stockton Record refuses Claude-User, and the Modesto Bee, the Sacramento Bee and the Lodi News refused or did not answer, so only 11 of 130 food places carry a press pick. The rating key (item 8) is the only quality bar such an area can have.
