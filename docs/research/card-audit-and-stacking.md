# Card audit, and the plan for stacked dates

Written 2026-12-11 after Blake asked for the leanest card that still says what the date is, and for dates that stack (an activity plus a meal nearby, picnics, other combos), with food and time preferences and opening hours in mind.

Parts 1 to 4 are live as of 2026-12-11 (the leaner card, opening hours, stacked dates). Preferences and pairings in Show me 3 followed the same day. The catalog gaps (food near remote parks) are not filled.

## 1. What the card said (measured)

Every idea the picker can offer was printed as card text: 132 ideas (108 places, 11 recurring, 8 annual, 5 at-home), across tonight, tomorrow and the weekend, at the widest distance and budget.

| Part of the card | How often | What it did |
| --- | --- | --- |
| Kind chip and title | 100% | Needed. Says what it is. |
| What kind of food | 0% | Missing. A restaurant card never said its cuisine: the data had it for 26 of 31 food places, but the tip line took the slot. |
| Reason line | 10% | Needed when present ("Opened about 4 weeks ago"). |
| Where and drive time | 100% | Needed. |
| When | 100% | On 80% of cards it was only "Tonight", the same word as the strip at the top. A real time (event hours, sunset arrive-by) showed on 20%. |
| Cost | 100% | Needed. 52% start "Usually", meaning the listing gave no price. |
| "Not confirmed" line | 59% | On 52% of cards it only repeated that the price was not confirmed, which "Usually" had just said. |
| Setting and vibe tags | 100%, 3.4 each | The setting tag matched the kind's own setting on 77% of cards (a sunset spot is outside). Vibe tags matched the kind's defaults on 39% of places. Only "Book ahead" (17%) changed what you do. |
| Tip | 100%, 71 characters | The one human line. But 51% of tips carry opening hours and 27% carry prices in prose, which the app cannot use. |
| "Cost breakdown and details" | 100% | Needed, too long. |

Average card: 248 characters in 9 or 10 parts.

## 2. What changed on the card (live)

Rule: the card holds only what two people need to say yes or no. Everything else is one tap away in the details sheet.

- Added: the cuisine, under the title, beside the reason ("Laotian · Opened about 3 weeks ago"). `Candidate.cuisine`.
- Removed: the When row when it only repeats the day in the header strip. A clock time, a sunset arrive-by, a part of the day or another day always shows (`whenLine` in `components/ResultCard.tsx`).
- Removed: "Not confirmed: price" from the card. The cost line's "Usually" says it once. The line still appears for a date or start time nobody confirmed, because those can spoil the night (`cardCautionText`). The sheet still lists everything.
- Removed: setting and vibe tags. They moved to the details sheet as one quiet line.
- Promoted: "Book or buy tickets ahead" from a tag to a fact row with its own icon.
- Shortened: "Cost breakdown and details" to "Details".
- The Show me 3 cards follow the same rules.

Across the same 132 ideas the card now averages 7 parts (it was 9 or 10, plus three or four tags).

## 3. The gap the audit found: opening hours

The catalog has no opening hours, only `closedDays` on 11 places. So tonight the picker offers Braid Bakery (its tip says "Open Wednesday to Sunday, 9 to 3") and The Bookmark Bookstore ("open daily 11am to 5pm"). 57 of 112 places state hours in their tip, in words the picker cannot read.

This is a truth problem on its own, and it blocks stacking: a pairing that sends a couple to a closed restaurant after sunset is a ruined night.

Done on 2026-12-11 for 71 of 112 places: see `opening-hours-2026-12.md`. The plan as written:

- Schema: `hours` on a spot, one entry per weekday with open and close times (and a second span for a split lunch and dinner service). `null` means the official page was not clear, never a guess.
- Source: the official page only, opened again, with `lastVerified` bumped. The 57 tips are a head start, not the source.
- Picker: a place is offered only when it is open for the whole visit. Unknown hours keep today's behavior and add "start time" style caution ("Hours not confirmed").
- Card: a real fact replaces prose ("Open until 9pm"), and tips go back to being tips.

## 4. Stacked dates (built 2026-12-11)

What shipped, against the design below:

- `lib/picker/pair.ts` holds the rules (`WANTS`: what each kind likes added, `ROLES`: what a food place can be) and `pairingsFor`. The table lives in code, not in `data/kinds.json`.
- An add-on is only ever a place with known opening hours, open for long enough after the two of you would arrive (an hour for a meal, 45 minutes for a treat).
- Near means a 15 minute walk, or up to 12 minutes by car.
- The combined cost may run to 1.25 times the budget, the same stretch the picker allows itself.
- Surprise us offers the pairing on the card. Show me 3 hints at it on each small card ("+ dinner nearby") and offers it in the details sheet. The state is kept per idea in `Picker.tsx` (`pairs`, `stackOf`), so the card, the list and the sheet agree.
- At-home dates and events without an exact place get no offer.
- Preferences (Settings): the day and time of day a search starts on (`usualWhen`, `usualTime`), food we love (a small score boost, a reason line, first among add-ons of its kind), food we skip (a hard filter for ideas and add-ons), and a switch for add-ons. Food is matched by `cuisineFamily` on a spot (`CUISINE_FAMILIES` in `lib/schema.ts`), read off the place's own `cuisine` wording. Places with no known cuisine are not affected.
- Not built: dietary needs (the catalog does not record them) and the extra food places near remote parks.

The design as written:

### The model

A date is one **main** idea, plus at most one **add-on**. The card always shows the main idea first, exactly as now. Under the tip, one quiet row offers a pairing that fits ("Add dinner after: Divan, Modern Turkish, 5 min from the park"). One tap adds it, "Another" swaps it, and it can be removed. Nothing is forced, and a card with no good pairing shows no row.

Why an offer and not an automatic combo: the draw stays simple and fast, a reroll still means one thing, and the couple keeps the choice (the research report's evidence on agency and on fewer, firmer choices).

### What goes with what

| Main | Add-on | Order |
| --- | --- | --- |
| Sunset spot, shoreline walk, garden | Dinner | Main first, then eat |
| Short hike, bike ride, paddle | Brunch or cheap eats | Main first ("earned it"), or coffee and a pastry before a morning start |
| Picnic spot | Pickup food (bakery, takeout, cheap eats) | Food first, then the park |
| Theater, comedy, live music, a timed event | Dinner before, or dessert after | Around the listed start time |
| Museum, bookstore, climbing, bowling, skating | Dessert, cafe or a drink | Main first |
| Restaurant or brunch | A walk, a view or dessert nearby | Eat first |
| At home (cook, movie, games, tasting) | Dessert or a bottle to pick up | Pickup first |

Each kind gets a `pairs` rule in `data/kinds.json` (role: meal, treat, pickup or none; before or after), so the table is data, not code.

### Rules for a pairing

- **Near.** Within a 15 minute walk (about 1.2 km) reads "5 min walk apart". Otherwise within about 10 minutes by car. The card says the gap between the two stops, not a second drive from home.
- **Open.** Open for the whole time it would be visited (needs section 3).
- **Fits the night.** Both parts fit the time available, and the total fits the budget. Toll and parking are counted once.
- **Fits the two of you.** Food preferences apply (below). The never list and "done recently" apply to both parts.
- **Says so honestly.** The combined cost reads "in all". A stop with no listed price still says "Usually".

### How it looks

- Offer row on the card (dashed, quiet, the add-on's color).
- Once added: two chips ("Sunset spot, then Dinner"), a title that names both, numbered stops with one line each, one where line, "Plan on about 3 hours", one cost "in all", and "Remove dinner".
- Lock it in saves both stops. The home plan reads "Tonight: Cesar Chavez Park, then Divan". Map opens directions with the second stop as a waypoint. The calendar entry covers both.
- A reroll rerolls the main idea and its pairing with it.

### Coverage today

Of 81 activity places, 54 have a meal place within about 10 minutes by car and 28 within a 15 minute walk. 15 have none within 8 km, all remote parks (Mount Diablo, Mount Tam, Muir Beach, Point Pinole, Angel Island and others). 9 of 14 picnic parks have pickup food within 5 km. The 23 meal places sit in Oakland (11), Berkeley (8), Albany (2), Alameda (1) and San Francisco (1).

So pairing works for about two thirds of ideas now. About 15 more food places near the gaps would cover the rest (same rule as ever: a URL that was actually opened).

### Preferences (Settings)

- **Food we love, food we skip.** Chips by family (pizza, Japanese, Korean, Vietnamese, Thai and Lao, Chinese, Indian and Himalayan, Mediterranean, Mexican, American, French, bakery and dessert, wine and drinks). Skip is a hard filter, love is a small boost. Needs a `cuisineFamily` on food places: today's `cuisine` is free text in 25 different wordings.
- **When we usually go out.** Evenings, afternoons or mornings, per weekday and weekend. Sets the starting filter, nothing more.
- **Offer a pairing.** Always, sometimes, or never.
- No dietary needs yet: the catalog does not record them, and guessing would break the facts rule.

## 5. Build order

1. Opening hours: schema, a research pass over the 112 places, picker and card. Fixes a live truth gap and unblocks the rest.
2. Pairing rules in the picker (`lib/picker/pair.ts`), with tests against the real catalog.
3. The offer row, the two-stop card, the plan, Map with a waypoint, the calendar entry.
4. Preferences in Settings, with `cuisineFamily` in the data.
5. Fill the catalog gaps: food near the remote parks, pickup near the five picnic parks without any.

Steps 2 and 3 are the feature Blake asked for. Step 1 has to come first.

## 7. The second stop, redone (2026-12-11, later)

Blake's report after using it: two options were shown and there was no way to go through more, and the prices looked odd with their big ranges.

What was wrong with the first version: it showed one option at a time behind "Show another" (a carousel in all but name), and once a stop was added the only control was Remove, so changing it meant removing and starting over. A date planned "with food" arrived already stacked, which hid the choosing entirely.

What it is now, and why:

- **A list, not one at a time.** Options are compared side by side: name, what it is, how far, open until when, and a price only when one is known. People choose better from a short, grouped list than by cycling through cards they cannot see together.
- **Groups a person would ask for.** "Dinner before", "Dessert after", "Something after". Only groups that really fit are shown.
- **A default for the undecided.** "Pick one for us" keeps the jar's character for the second stop too.
- **Controls where the thing is.** A chosen second stop has Another, All N and Remove directly under it, on the card and in the details sheet. "Another" stays with the same kind of stop when it can and has no limit: the first idea is a draw (the research report found a choice that feels final is liked more), the second stop is plainly a choice.
- **One way in.** A card with one stop asks one question, "Add a second stop", and says underneath what kinds are on offer.

Prices changed at the same time: nothing is shown when the listing gives no price, and what is shown is tighter ("from $50" for wide ticket tiers, the way ticket sellers say it; "about $70" for what a dinner tends to run).

