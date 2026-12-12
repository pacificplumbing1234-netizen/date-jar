# Similar apps and premium feel: research for Date Jar

Written December 10, 2026. This report joins a first-hand audit of the live app and its code with six sets of research notes: couples and date-idea apps, help-us-decide tools, local discovery, the best-made consumer apps, iPhone home-screen web app limits, and published craft guidance. A second, skeptical pass then checked the main ideas against the code and changed the order of the recommendations. Read the short version, then section 6. The rest is evidence. Several sites blocked the research (Reddit, Atlas Obscura, AllTrails, DoTheBay, Eater and others). Review text is paraphrased, not quoted. Almost nothing visual in other apps could be seen, because the tools read page text, not screenshots. Date Jar's animation timing was read from its code, not watched. Its events feed was empty, so event cards could not be observed. Nothing was tested on a real iPhone. Claims that rest on a search snippet, on memory or on an inference say so.

## The short version

- **The core loop is the strong part.** Reviewers of similar apps praise the very thing Date Jar already does: ending the back and forth with one good plan ([DateMore reviews](https://apps.apple.com/us/app/id6756402865), [a Mystery write-up](https://seattlerefined.com/lifestyle/new-mystery-app-plans-date-night-for-you-but-keeps-it-a-secret)). No app we found combines weather fit, a real place, a cost for two, one answer and a limited reroll (an inference from what was found).
- **The foundations already meet the house standard.** Motion, type, palette and copy are good. Do not "fix" them.
- **The biggest gap is truth, not theater.** Cards fall back to a generic reason that is sometimes false, and the calendar file and Our dates show a start time no source gave. Both break the app's own "facts from the source only" rule today.
- **Premium comes from restraint more than pictures:** a choice that feels final ([Gilbert and Ebert 2002](https://gwern.net/doc/psychology/2002-gilbert.pdf)), an honest "updated" date ([Resy](https://blog.resy.com/the-hit-list/sf-restaurants-oct-2026/)), and no streaks, ads or nags.
- **Rich without photos is a solved problem** (type, depth, one emblem, motion at one rare moment), but it can wait until after four real date nights.
- **The iPhone sets hard limits:** no haptics (the small buzz under a tap), an emailed link cannot open the installed app, the installed app shares nothing with Safari, and the status bar area has an open bug. The calendar handoff is unverified.
- **Do next, in order:** (1) make every card true, (2) test the handoffs on Blake's iPhone and fix only what is broken, (3) one layout and state pass around a pinned action bar, (4) make "Lock it in" land, (5) the reveal, carefully. Then stop and use it for four date nights.
- **Decide now, build later:** milestone 6 should sign in with a typed email code, not an emailed link. The plan currently says link.

## 1. Where Date Jar falls short today

Already good. Keep these as they are:

- Motion: a strong custom easing curve, press feedback on every control, exits faster than entrances, transitions that can be interrupted, and support for the iPhone's reduced-motion and higher-contrast settings.
- Type and color: a serif tuned for headlines, the system font for controls, a warm near-black and cream palette, one accent per group of date kinds, and a lowest noted text contrast of 5.2 to 1.
- Shell: padding that clears the notch and home indicator, 44px tap targets, and a simple jar-and-heart icon with no text.
- Copy is plain and honest, and buttons and live updates are labelled for screen readers.

The gaps, grouped as in the audit:

**A. The big moments are flat**

- **A1.** No anticipation in the reveal: a 150ms fade and a 340ms card entrance, and the jar never appears. Read from the code, not watched.
- **A2.** A reroll uses the same entrance as a first draw. Also read from the code.
- **A3.** The reroll pills (small rounded buttons) jump, because they sit under a card whose height changes. A tap missed. This is the one defect in this group that was observed.
- **A4.** Using both rerolls ends in silence: two grey pills and no "this is the one".
- **A5.** "Lock it in" is the flattest moment. It fires a toast (a small pop-up message) over the header and returns to a home screen that still asks "What are we doing tonight?".
- **A6.** Rating a date gets no acknowledgment.

**B. Content and copy**

- **B1.** When the picker (the code that chooses an idea) has no real reason, the colored reason line falls back to the generic blurb for the kind of date. It is sometimes false: a museum was described as a play or a movie in a grand old theater.
- **B2.** With one date in history, all three "Show me 3" cards carried the same reason.
- **B3.** Place text repeats itself ("Downtown Berkeley, Berkeley").
- **B4.** A time appears that no source gave. When a listing has no start time, the card says "Tonight", but the calendar file is written with the app's internal suggested start, and Our dates then shows it ("Today, 6:30pm"). This breaks the "facts from the source only" rule today. Under a Tonight filter, one idea was also labelled "This afternoon".
- **B5.** Hedges are louder than the idea: an amber box, "check the listing" and "Check before you go", with no single quiet pattern.
- **B6.** Placeholder names. The pills say "You: reroll" and "Partner: reroll" until someone finds Settings.
- **B7.** The home headline never changes, whether a date is locked in or a rating is due.
- **B8.** About shows "0 dated events from this week's listings" and a raw date.

**C. Layout, type and richness**

- **C1.** The filter summary pill wraps and leaves one word alone on a line.
- **C2.** The weather strip is cut off at the right edge while it loads.
- **C3.** Home has a large dead zone and no identity beyond a faint glow. The jar is a 20px mark.
- **C4.** The result card is text on a dark panel. Kinds have a color but no emblem.
- **C5.** The details sheet (the panel that slides up) repeats the whole card before adding anything. Map, Listing and Calendar sit below the fold.
- **C6.** The filter sheet is long (8 groups, 33 small tappable labels), and "Show me 3" exists only inside it.
- **C7.** "Show me 3" has an unlimited "Three more", which undercuts "show 3, never 30" and the one-reroll rule.

**D. States**

- **D1.** Our dates is a utility drawer: a one-line empty state and a plain list.
- **D2.** "Cancel it" removes a planned date at once, with no undo.
- **D3.** There is no launch image, so opening from the home screen may show a blank frame first. Not confirmed on a phone.
- **D4.** There is no offline cache. Every launch needs the network.

**E. Web app shell**

- **E1.** No sound, no share sheet, and no haptics (which iOS does not allow on the web). The calendar file is handed over as an in-page download, a method with a history of failing in home-screen web apps. Not tested on a phone.
- **E2.** There is no help for adding the app to the home screen.
- **E3.** Dark only. Fine as a deliberate choice.

**Found in the later code check**

- The catalog's short "tips" are mostly logistics (hours, prices, closed days), not reasons to go.
- The daily job that builds the events list strips Funcheap's "Sponsored", "Top Pick" and "Annual Event" labels before the app can use them.
- The events file was empty, which is why About shows 0 events.

## 2. What we studied

Each block gives what the product is, its loop, what feels premium, what feels cheap, and the lesson.

### Couples and date-idea apps

**The Adventure Challenge.** A book of 50 scratch-off dates. *Loop:* read the hint icons, scratch, do it. *Premium:* a no-take-backs rule makes the choice final ([official site](https://www.theadventurechallenge.com/pages/home)). *Cheap:* some dates read as corny, and the rule leaks when weather or supplies fail ([Reviewed](https://reviewed.com/health/content/adventure-challenge-review)). *For Date Jar:* copy the commitment.

**DateMore.** An iPhone date planner with 6 ratings, and the nearest twin. *Loop:* Surprise Us, Plan Tonight or Pick a Mood, then rate in one tap. *Premium:* a surprise date that hides its details from the partner ([App Store](https://apps.apple.com/us/app/id6756402865)). *Cheap:* conflicting prices on its own page. *For Date Jar:* a feature checklist, not a polish benchmark.

**Mystery (as it ran in 2020).** Concierge-planned surprise dates in Seattle, now apparently gone. *Loop:* set likes, a date and a budget, then follow the app. *Premium:* each place revealed on approach, and no bill during the night ([Seattle Refined](https://seattlerefined.com/lifestyle/new-mystery-app-plans-date-night-for-you-but-keeps-it-a-secret)). *Cheap:* nothing in the one article read. *For Date Jar:* a surprise mode, after login.

**Couplet and WeDo.** Swipe-to-match apps for date ideas. *Loop:* each person swipes in private, and only mutual yeses show ([Couplet](https://apps.apple.com/us/app/-/id1593016036), [WeDo](https://apps.apple.com/us/app/-/id6757436887)). *Premium:* WeDo frames a session as tonight's deck. *Cheap:* Couplet lists eight price points. *For Date Jar:* the rules for Swipe together.

Checked but not written up: [Official](https://techcrunch.com/2025/02/19/bumble-sunsets-fruitz-and-official-as-it-looks-to-cut-costs) (discontinued), [Cobble](https://www.datingscout.com/cobble/review) (listing error, and it appears to have moved to group planning), [Paired](https://www.thequalityedit.com/articles/paired-app-review) (each question says why it is asked), [Cupla](https://apps.apple.com/us/app/cupla/id1557764033), [Flamme](https://apps.apple.com/app/id1583601044) and [Candle](https://apps.apple.com/us/app/6743355635) (the warning on streaks), [Evergreen](https://apps.apple.com/us/app/evergreen-relationship-growth/id1573360122), [Agapé](https://apps.apple.com/app/id1507907556), [Lovewick](https://apps.apple.com/us/app/id1516199115), [Between](https://justuseapp.com/en/app/458035189/between-the-app-couples-love/reviews), [Cupple](https://apps.apple.com/us/app/-/id6757566178), [TwoTonight](https://apps.apple.com/app/twotonight/id6764087233), [Dateful](https://apps.apple.com/app/id6768337441) and [Best Date Ever](https://apps.apple.com/us/app/-/id6748460083).

### Help-us-decide tools

**Wheel of Names.** A free wheel website, suited to classrooms and streams. *Loop:* type names, spin. *Premium:* it says the wheel cannot be rigged ([FAQ](https://wheelofnames.com/faq)). *Cheap for two people:* the open-source wheel code it appears to run on (that link is from memory) defaults to a 10 second spin with applause and confetti ([config file](https://raw.githubusercontent.com/momander/wheel-spinner/master/static/WheelConfig.js)). *For Date Jar:* borrow the honesty, not the spin.

**Chwazi.** A finger chooser, fully offline, in use since 2013. *Loop:* everyone touches the screen and one finger wins. *Premium:* a decision in seconds, and reviewers praise a rebuild that fixed the frame rate and removed a loading screen ([App Store](https://apps.apple.com/us/app/id689674978)). *Cheap:* nothing found. *For Date Jar:* instant load and steady frames are part of the reveal.

**Where2Eat and Unforkd.** Swipe-to-match food pickers for groups. *Loop:* a host shares a code or link, everyone swipes, and all-yes is a match. *Premium:* no account, and when nothing matches Where2Eat shows the unmatched yes votes ([Where2Eat](https://apps.apple.com/us/app/id6757765189), [Unforkd](https://apps.apple.com/us/app/unforkd/id6760378149)). *Cheap:* Where2Eat puts cuisine filters behind payment. *For Date Jar:* Swipe together must always end with something.

**Couchers and Tenders.** Two swipe apps last updated in 2021 and 2022. *Loop:* the same. *Premium:* nothing to copy. *Cheap:* one match in about 40 titles ([Couchers](https://apps.apple.com/us/app/couchers/id1513792137)), and a deck that ran dry after about 10 options ([Tenders](https://apps.apple.com/us/app/-/id1606224787)). *For Date Jar:* what failure looks like.

Checked but not written up: [Date Jar: Couples Dating Ideas](https://apps.apple.com/us/app/id6751650628) (a marble jar that shares our working name, with streaks and badges), [Shake N Date](https://apps.apple.com/au/app/shake-n-date/id1546058020) (paid reshakes), [Tiny Decisions](https://apps.apple.com/us/app/tiny-decisions-spin-wheel/id1338769645) (ads, and a paid option that hides the weights), [Tonight's Date](https://apps.apple.com/ph/app/tonights-date/id6758588466) (closest in concept, no ratings), [Matched](https://apps.apple.com/us/app/-/id1623287922) (not updated since 2024), [Swatched](https://www.producthunt.com/products/swatched/reviews) (listing not found) and [Dinder](https://www.producthunt.com/products/dinder) (stale).

### Local discovery

**The Infatuation.** Restaurant reviews by paid staff. *Loop:* read a verdict, then book. *Premium:* a card that reads fully as text ([Oakland guide](https://www.theinfatuation.com/san-francisco/guides/the-best-oakland-restaurants-and-bars)), and an honest "not rated yet" state ([ratings explainer](https://www.theinfatuation.com/ratings-explainer)). *Cheap:* card-brand labels under some ratings and an app prompt on every page. *For Date Jar:* say nothing when there is nothing true to say.

**Resy Hit List.** A monthly editorial list inside a booking product. *Loop:* read the list, book. *Premium:* a dated "Updated" stamp, a note of what is new this month, and no booking button where a place cannot be booked ([Hit List, October 2026](https://blog.resy.com/the-hit-list/sf-restaurants-oct-2026/)). *Cheap:* older reviews call the app's search unintuitive ([App Store](https://apps.apple.com/us/app/resy/id866163372)). *For Date Jar:* a "checked" date on places, and "new this month" for milestone 8.

**Fever.** A ticket marketplace for "experiences". *Loop:* browse, buy. *Premium:* a strip of five labelled facts (duration, indoor, ages and so on) and a from-price that includes the fee ([event page](https://feverup.com/m/470905)). *Cheap:* add-on upsells, and review excerpts from February 2025 on a December 2026 event. *For Date Jar:* the model for the details sheet.

**Funcheap.** Free and cheap Bay Area event listings, and Date Jar's own events source. *Loop:* scan, click out. *Premium:* a feed title that is a complete text card: date, name, price ([feed](https://feeds.feedburner.com/funcheapsf_recent_added_events/)). *Cheap:* data errors (one page gave two street numbers), "Sponsored" tags on the first three feed items seen, and about 30 unrelated events under each listing ([event page](https://sf.funcheap.com/walnut-creek-on-ice-til-jan-18-2027/)). *For Date Jar:* a facts feed only. Keep its labels so paid items can be dropped or marked.

Checked but not written up: [Beli](https://apps.apple.com/us/app/beli/id1478375386) (a one-tap rating, but streaks and a paid streak repair), [Michelin Guide](https://guide.michelin.com/us/en/california/oakland/restaurant/commis) (a like counter showed an unfilled placeholder), Tock (folding into Resy, per a [news item](https://restaurantbusinessonline.com/technology/reservation-services-resy-tock-are-merging) seen only as a search summary), [Eventbrite](https://www.eventbrite.com/platform/api) (public event search closed in 2019), [Time Out](https://www.timeout.com/oakland/things-to-do/best-things-to-do-in-oakland) (a 2019 page under a "Right Now" title), [Atlas Obscura](https://apps.apple.com/us/app/id1563250221) (site blocked, app listing read), [AllTrails](https://apps.apple.com/us/app/alltrails-hike-bike-run/id405075943) and [DoTheBay](https://dothebay.com/p/about) (blocked), and [Google Maps lists](https://support.google.com/maps/answer/7280933).

### Craft benchmarks

**Things 3.** A calm to-do app, and Mac App of the Year for 2026 ([SlashGear](https://www.slashgear.com/2338985/apple-2026-mac-app-of-year-award-winner/)). *Loop:* add, organize, check off. *Premium:* a row that lifts into a card while the list fades back, and mostly white space with bold type ([MacStories](https://www.macstories.net/reviews/things-3-beauty-and-delight-in-a-task-manager/)). *Cheap:* nothing found. *For Date Jar:* the details sheet should feel like the card unfolding, not a second copy of it.

**Flighty.** A flight tracker built to be calm. *Loop:* add a flight, glance. *Premium:* one line per flight, like an airport departure board, and a screen that changes before you need it to ([Apple, Behind the Design](https://developer.apple.com/news/?id=970ncww4)). *Cheap:* its signature features sit behind a paid tier ([pricing](https://flighty.com/pricing)). *For Date Jar:* a home screen that changes with state.

**(Not Boring) apps.** Playful utilities by a two-person studio. *Loop:* an everyday task treated as a game. *Premium:* all the craft goes into one control, tuned through thousands of versions while ordinary controls were left stock ([Apple, Behind the Design](https://developer.apple.com/news/?id=9ab1g4r3)). *Cheap:* nothing found. *For Date Jar:* save craft for the rare moments, and tune by eye on a real phone.

**Gentler Streak.** A fitness tracker for people put off by pressure. *Loop:* move, check in. *Premium:* encouragement in place of insistent reminders ([Apple Design Awards 2024](https://developer.apple.com/design/awards/2024/)), and a break that never resets progress ([its site](https://gentlerstories.com/gentlerstreak/)). *Cheap:* nothing found. *For Date Jar:* history and ratings must never make either person feel behind.

Checked but not written up: Family (being shut down, per [Cointelegraph](https://cointelegraph.com/news/aave-shuts-down-avara-family-wallet-refocus-defi), though its design essay [Family Values](https://benji.org/family-values) is cited below), Amie (pivoted to meeting notes in 2025, per a [competitor's blog](https://www.usecarly.com/blog/what-happened-to-amie/)), and [Apple Invites](https://www.apple.com/newsroom/2025/02/introducing-apple-invites-a-new-app-that-brings-people-together/), [Apple Weather](https://techcrunch.com/2021/06/07/apple-finally-updates-its-weather-app-with-dynamic-backgrounds-maps-and-way-more-data/), [Copilot Money](https://www.copilot.money/changelog) and [Airbnb](https://onethingnewsletter.substack.com/p/airbnbs-relaunch-and-the-texture), cited where they apply.

## 3. How the best apps feel rich without photos

The question: we cannot use photos of the couple, and photos of places raise rights problems, so how do the best apps feel rich without them?

The short answer: they make type the picture, build real depth, add one small emblem, and save motion for one rare moment. Apple's own 2026 list of what craft is made of names fonts, color, clear icons and responsive animation, and does not mention photography ([WWDC26 session 250](https://developer.apple.com/videos/play/wwdc2026/250/)). One honest limit: we found no product that shows a place card with no photo at all, so the ranking is design reading, not measured results. None of it is in the top five. It waits until after four real date nights (a6 in section 5).

Ranked by effect for the cost:

1. **Type as the picture.** Things is mostly white space and bold type ([MacStories](https://www.macstories.net/reviews/things-3-beauty-and-delight-in-a-task-manager/)). The Infatuation's card works as pure text ([Oakland guide](https://www.theinfatuation.com/san-francisco/guides/the-best-oakland-restaurants-and-bars)). In Date Jar: the serif title set large and tight, with where, when and cost as short aligned lines. Free, and mostly in place.
2. **Depth done with care.** In dark mode, depth comes from lighter raised surfaces, not from stacked shadows ([Apple, Dark Mode](https://developer.apple.com/design/human-interface-guidelines/dark-mode.md)). In Date Jar, which is dark only: a card one step lighter than the page, with a hairline border ([Vercel guidelines](https://vercel.com/design/guidelines)). Free.
3. **One emblem per group.** Copilot Money uses emoji as the face of each category ([changelog](https://www.copilot.money/changelog)). Airbnb's icons read as tiny objects ([One Thing](https://onethingnewsletter.substack.com/p/airbnbs-relaunch-and-the-texture)). In Date Jar: at most seven emblems, one per group of kinds, not one for each of the 45 kinds. Free with system emoji or the icon set already in the app.
4. **Motion at one rare moment.** Family's rule is that delight can grow as an action gets rarer ([Family Values](https://benji.org/family-values)). In Date Jar: the reveal and "Lock it in". Nothing else needs to move.
5. **History as a keepsake.** Flighty turns past flights into artwork ([Behind the Design](https://developer.apple.com/news/?id=970ncww4)). In Date Jar: kept slips in Our dates.
6. **Color that means something.** Apple Weather keys its background to the sun and the forecast ([TechCrunch](https://techcrunch.com/2021/06/07/apple-finally-updates-its-weather-app-with-dynamic-backgrounds-maps-and-way-more-data/)). In Date Jar: a home screen top that reflects tonight's sky. Optional, and risky right now, because it sits where the status bar bug lives (section 4).

Skip these:

- **Illustration or a mascot,** as Gentler Streak has ([Apple, Behind the Design](https://developer.apple.com/news/?id=3m0ht22s)). It needs an illustrator.
- **Animated vector or 3D objects.** Rive's free plan shows its own splash screen, and removing it costs $9 per seat per month, over budget before any artwork ([Rive pricing](https://rive.app/pricing)).
- **Live shader backgrounds.** They redraw every pixel on every frame, and no iPhone battery data was found ([Paper Shaders](https://github.com/paper-design/shaders)).
- **Glass and heavy blur on content.** Apple keeps its glass material out of the content layer ([Apple, Materials](https://developer.apple.com/design/human-interface-guidelines/materials.md)), and large blurs are slow ([Rauno Freiberg](https://interfaces.rauno.me/)).
- **Maps as pictures, AI pictures and sound.** See the rejected list in section 5.

## 4. What an iPhone home-screen web app can and cannot do today

Versions the notes confirmed: iOS 27.2.1 (released November 9, 2026) with Safari 27.2 is the latest public version, and iOS 27.3 was at release candidate on December 7, 2026 ([Apple releases](https://developer.apple.com/news/releases/), [Safari 27.2](https://webkit.org/blog/18515/webkit-features-for-safari-27-2/)). The community compatibility table used here was last updated October 13, 2026 and covers up to iOS 27.0 ([firt.dev](https://firt.dev/notes/pwa-ios/)). Nothing in this table was tested on a phone.

| Capability | Status | What it means for Date Jar | Source |
|---|---|---|---|
| Notifications | Work for an installed app since iOS 16.4. Free. Permission can only be asked from a tap. Custom sounds are unverified. | Possible after login, opt-in only. Not needed now. | [WebKit, web push](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) |
| Haptics | Not available. iOS has no vibration support for web pages. A hidden-switch trick is reported patched in iOS 26.5 (a library's own README, not confirmed by Apple). | Do not promise a buzz on the reveal. Press states must carry the feel. | [firt.dev](https://firt.dev/notes/pwa-ios/), [ios-haptics README](https://unpkg.com/ios-haptics@3.1.1/README.md) |
| Sound | Works after a tap. By default the silent switch mutes it (community-reported). A bug that broke audio on reopening was fixed in iOS 26.2. Not fully verified inside an installed app. | Skip. If tried later: off by default, with a setting. | [Safari 26.2 notes](https://developer.apple.com/documentation/safari-release-notes/safari-26_2-release-notes.md), [WebKit bug 237322](https://bugs.webkit.org/show_bug.cgi?id=237322) |
| Launch (splash) screens | Partly. iOS builds none on its own. Only older "startup image" links work, and each must match the screen size exactly. Sources disagree on what shows otherwise: the last screen seen (Apple, 2016) or white (web.dev). Unverified. | Check the launch on Blake's phone first. A matching background color is the cheap guard. Launch images come later. | [firt.dev](https://firt.dev/notes/pwa-ios/), [Apple archive](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/ConfiguringWebApplications/ConfiguringWebApplications.html), [web.dev](https://web.dev/learn/pwa/enhancements) |
| Safe areas and the status bar bug | Safe areas work. An open bug since iOS 26.1 can make the top inset read as zero and leave a blurred strip. Reported up to 27.2.1. A fix for a top blur is listed in the 27.3 beta, not confirmed to be the same bug. | Keep a minimum gap at the top, and retest after 27.3. | [WebKit bug 301994](https://bugs.webkit.org/show_bug.cgi?id=301994), [Safari 27.3 beta notes](https://developer.apple.com/documentation/safari-release-notes/safari-27_3-release-notes.md) |
| Offline | Works. An installed app can keep an offline copy of itself. Saved data can still be cleared when the phone is short of space. | Later, after milestone 6. A cache can serve a stale catalog. | [firt.dev](https://firt.dev/notes/pwa-ios/), [WebKit storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/) |
| Page transitions | Work. View transitions (iOS 18) and entry styles (17.5) are there. Script-driven animation runs near 60 frames a second by default (community-reported). | Everything a reveal needs exists. Do not promise 120Hz smoothness. | [Safari 18.0 notes](https://developer.apple.com/documentation/safari-release-notes/safari-18-release-notes.md), [WebKit, Safari 17.5](https://webkit.org/blog/15383/webkit-features-in-safari-17-5/), [WebKit bug 272226](https://bugs.webkit.org/show_bug.cgi?id=272226) |
| Sharing and the calendar file | Partly. The share sheet works from a tap, but calendar files are not on the documented list of shareable types. Downloads from installed apps have a history of failing silently (search snippets). No source covers iOS 26 or 27. | Unverified, and the most important thing to test. Keep the file made on the phone. Maps links should open in a new tab so the card survives. | [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share), [WebKit bug 216918](https://auto-bugs.webkit.org/show_bug.cgi?id=216918), [firt.dev, iOS 12.2](https://firt.dev/ios-12.2/) |
| Login links and storage isolation | A link cannot open the installed app. It opens Safari. The installed app shares no storage with Safari. Only cookies are copied, once, at install (iOS 17.2). | Milestone 6 should use a typed code. Each phone's installed app starts empty. | [WebKit, Safari 17.2](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/), [firt.dev](https://firt.dev/notes/pwa-ios/) |
| Larger text | Not automatic. Safari follows the iPhone's text size only if the page opts in with a special system font setting and relative sizes. This rests on one 2026 article and a search snippet. | Sizes are already relative. The opt-in is missing. Unverified on a phone. | [Adrian Roselli](https://adrianroselli.com/2026/02/honoring-mobile-os-text-size.html), [caniuse](https://caniuse.com/wf-meta-text-scale) |
| The add-to-home-screen moment | Manual only: Share, then Add to Home Screen. There is no install prompt. Since iOS 26, every site added this way opens as an app by default. | Two people install once. A help card is a small, later extra. | [WebKit, Safari 26.0](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/), [web.dev](https://web.dev/learn/pwa/installation-prompt) |

## 5. Ranked shortlist

### (a) Polish for what already exists

Ranked strongest first. The first five are the five in section 6, in build order.

#### a1. Make every card true

- **What it is:** Nothing on a card, in Our dates or in the calendar file that the source or the picker cannot back.
- **Who does it well:** [The Infatuation](https://www.theinfatuation.com/ratings-explainer) has an honest "not rated yet" state. [Resy](https://blog.resy.com/the-hit-list/sf-restaurants-oct-2026/) dates its list.
- **Why it matters on a weeknight:** One answer only works if you believe it. [Time Out](https://www.timeout.com/oakland/things-to-do/best-things-to-do-in-oakland) shows the cost: a "Right Now" title over a 2019 page.
- **In Date Jar:** *Times:* a clock time shows only where the listing gave one, on the card, in Our dates and in the calendar file. Today the file always writes the app's internal start, so "Tonight" becomes "6:30pm". An all-day entry is one fix (an inference). Also fix "This afternoon" under a Tonight filter, and "Downtown Berkeley, Berkeley". *Reason line:* only the picker's real reasons (last chance, just added, opened recently, in season, new to you, dry skies for sunset, good for a rainy day, you said again). With none, hide it. Never the kind blurb, and never one reason on all three "Show me 3" cards. The tip stays in its lower slot. *Hedges:* one quiet grey line, such as "Price not confirmed. Check the listing.", with no "we" ([Apple's writing guide](https://developer.apple.com/design/human-interface-guidelines/writing.md)). *Feed:* keep the "Sponsored" label so those listings can be dropped or marked. *Details sheet:* "Checked Dec 3", for places only.
- **Answers:** B1, B2, B3, B4, B5.
- **Effort:** small to medium.
- **Depends on:** The picker's reason list, the calendar file builder (`lib/picker/links.ts`), and the feed step that strips labels.
- **Risk:** Constraint flags: the invented time breaks "facts from the source" today, and a "checked" date on an event would itself be invented. Cards look barer with no reason line. A hand-written "why go" line per place is an optional, larger job for after real use.

#### a2. Test the handoffs on Blake's iPhone, and fix only what is broken

- **What it is:** Four checks from the home-screen icon: the calendar file, the Map link, the top edge and the launch color.
- **Who does it well:** [TwoTonight](https://apps.apple.com/app/twotonight/id6764087233) routes to Maps in one tap, and [Dateful](https://apps.apple.com/app/id6768337441) saves to the calendar in one tap.
- **Why it matters on a weeknight:** Map and calendar are the last taps before leaving the house, and bad moments stick harder than good ones ([NN/g](https://www.nngroup.com/articles/peak-end-rule/)).
- **In Date Jar:** (1) Tap "Add to calendar". This is the biggest unverified item in the notes: downloads from installed web apps have a history of failing silently ([WebKit bug 216918](https://auto-bugs.webkit.org/show_bug.cgi?id=216918), a search snippet). If it fails, try handing the same file to the share sheet. (2) Tap Map, then come back. Is the card still there? A link that opens in a new tab is the known guard ([firt.dev](https://firt.dev/ios-12.2/)). (3) Check the top edge for a blurred strip or a header under the clock ([WebKit bug 301994](https://bugs.webkit.org/show_bug.cgi?id=301994)). The guard is a minimum top gap. (4) Watch the launch for a white flash. The guard is a matching page background (an inference in the notes).
- **Answers:** E1, D3.
- **Effort:** small.
- **Depends on:** Blake's phone, and a note of its iOS version.
- **Risk:** Constraint flag: keep the calendar file made on the phone. A server-made file would see the plan. Results may differ on iOS 27.3 ([beta notes](https://developer.apple.com/documentation/safari-release-notes/safari-27_3-release-notes.md)).

#### a3. One layout and state pass, built around a pinned action bar

- **What it is:** One pass that fixes where things sit and what each state says.
- **Who does it well:** [Fever](https://feverup.com/m/470905) leads with a strip of labelled facts. Apple's fluid interface talk asks that each element keep one consistent place ([WWDC18](https://developer.apple.com/videos/play/wwdc2018/803/)).
- **Why it matters on a weeknight:** The moving reroll pills are the one defect actually seen in the app's big moment. Directions should be one tap from the card.
- **In Date Jar:** Rerolls and "Lock it in" sit in a bar fixed at the bottom (A3). Map goes on the card itself, as the plan's own spec asks, and the details sheet stops repeating the card (C5). When both rerolls are used, a line says so: "That's both rerolls. This is the one." (A4). "Three more" gets a cap, in line with the plan's "show 3, never 30" (C7). "Cancel it" gets Undo, as "Never again" has (D2, [Vercel guidelines](https://vercel.com/design/guidelines)). Fix the lone word in the filter pill and the clipped weather strip (C1, C2). An empty Our dates invites: "No dates yet" with a "Surprise us" button (D1, [NN/g](https://www.nngroup.com/articles/empty-state-interface-design/)). A rating gets a small inline thank you (A6, [Rauno Freiberg](https://interfaces.rauno.me/)).
- **Answers:** A3, A4, A6, C1, C2, C5, C7, D1, D2.
- **Effort:** medium.
- **Depends on:** a1, so the moved pieces show true text.
- **Risk:** Nine small changes can sprawl. Build the bar first. It must clear the home indicator.

#### a4. Make "Lock it in" land

- **What it is:** The card settles into tonight's plan, and the home headline becomes the plan.
- **Who does it well:** [The Adventure Challenge](https://www.theadventurechallenge.com/pages/home) makes a choice final. [Flighty](https://developer.apple.com/news/?id=970ncww4) changes what is on screen as the day moves on. [Apple Invites](https://www.apple.com/newsroom/2025/02/introducing-apple-invites-a-new-app-that-brings-people-together/) puts directions on the card.
- **Why it matters on a weeknight:** People who could swap a choice liked it less, though about two thirds wanted the option ([Gilbert and Ebert 2002](https://gwern.net/doc/psychology/2002-gilbert.pdf)). The peak and the end of an experience shape how it is remembered ([peak-end meta-analysis](https://ideas.repec.org/a/eee/jobhdp/v170y2022ics0749597822000334.html)). The reveal is the peak. "Lock it in" is the ending, and today it is a pop-up.
- **In Date Jar:** On "Lock it in", the card settles and the home headline changes from "What are we doing tonight?" to "Tonight: Indian Rock Park", with Map and a quiet "Cancel" that has Undo. A time shows only when it is real: a listed start, or the sunset arrive-by the app already computes. The Calendar button joins only once a2 proves the handoff.
- **Answers:** A5, B7.
- **Effort:** medium.
- **Depends on:** a1, a2 and a3.
- **Risk:** No invented leave-by time, and no confetti: Apple's 2026 design talk says delight is not confetti added at the end ([WWDC26 session 250](https://developer.apple.com/videos/play/wwdc2026/250/)). Keep the exit easy for when plans change.

#### a5. The reveal, carefully

- **What it is:** Now, a reroll that is visibly lighter and quicker than a first draw. Later, and only if needed, a staged first draw.
- **Who does it well:** Halo 5 kept its reveal short because people open several in a row ([Kotaku](https://kotaku.com/why-opening-loot-boxes-feels-like-christmas-according-1793446800)). [(Not Boring)](https://notbor.ing/words/the-most-satisfying-checkbox) built one control as a windup, a build-up and a burst.
- **Why it matters on a weeknight:** The couple may reroll within seconds. Apple says not to make people wait on an animation they see more than once ([Apple, Motion](https://developer.apple.com/design/human-interface-guidelines/motion.md)).
- **In Date Jar:** Step one: give the reroll a shorter swap with no build-up, as the house rules ask for repeat actions ([Emil Kowalski](https://raw.githubusercontent.com/emilkowalski/skills/main/skills/choreograph/SKILL.md)). Step two: watch today's reveal on a real iPhone over the first date nights. Gaps A1 and A2 were read from code, not watched. Step three, only if it still reads as a page change: a staged version with the title first, readable by about half a second and finished within about a second ([NN/g on duration](https://www.nngroup.com/articles/animation-duration/), [NN/g on response times](https://www.nngroup.com/articles/response-times-3-important-limits/)), with tap to skip and a cross-fade under the iPhone's Reduce Motion setting.
- **Answers:** A2 now. A1 later, if a real phone confirms it.
- **Effort:** small now, medium later.
- **Depends on:** a3, so nothing jumps while it plays.
- **Risk:** No hint stage. The weather is already on the strip, distance and budget are the couple's own filters, and the research on waiting only supports showing real work ([labor illusion](https://ideas.repec.org/a/inm/ormnsc/v57y2011i9p1564-1579.html)). One research note's 2 to 4 second figure is its own estimate between known figures, and it says so. No haptics.

#### a6. Richness without photos (after four date nights)

- **What it is:** An emblem per group and better depth. Sky-keyed color is optional.
- **Who does it well:** [Copilot Money](https://www.copilot.money/changelog) for emoji as identity.
- **Why it matters on a weeknight:** The home screen has a dead zone, and cards carry nothing visual beyond a color.
- **In Date Jar:** At most one emblem per group (7 groups, not 45 kinds), next to the kind's name on the card. Depth from a card one step lighter than the page ([Apple, Dark Mode](https://developer.apple.com/design/human-interface-guidelines/dark-mode.md)), not from stacked shadows.
- **Answers:** C3, C4.
- **Effort:** medium.
- **Depends on:** Four real date nights first.
- **Risk:** Sky color sits where the status bar bug lives, so it is risky right now. Every variant must hold 4.5 to 1 contrast ([WCAG](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)).

### (b) Features that deepen the core loop

All four wait for real use or for login.

#### b1. "Show me 3" as a handoff (after real use)

- **What it is:** One person crosses one off, and the other picks from the two left. Roles swap next time.
- **Who does it well:** The 5-2-1 method couples already use for dinner ([MEL Magazine](https://melmagazine.com/en-us/story/where-do-you-want-to-eat-solutions)).
- **Why it matters on a weeknight:** Both people get a say without a debate.
- **In Date Jar:** "You: cross one off", then "Partner: pick one", then "Lock it in". Shorten the long filter sheet in the same pass.
- **Answers:** C6, building on the cap in a3.
- **Effort:** medium.
- **Depends on:** Real use first. It works on one phone.
- **Risk:** It comes from low-tech habits, not from any tested app.

#### b2. "Our dates" as a keepsake (after real use)

- **What it is:** Past dates as kept slips with a date stamp, and a count of kinds tried. No streaks or scores.
- **Who does it well:** [Flighty](https://developer.apple.com/news/?id=970ncww4) turns history into artwork. [Atlas Obscura](https://apps.apple.com/us/app/id1563250221) awards stamps.
- **Why it matters on a weeknight:** Looking back is something reviewers single out ([Candle](https://apps.apple.com/us/app/6743355635)).
- **In Date Jar:** Our dates opens on the slips. One line on top, such as "6 dates, 4 kinds".
- **Answers:** D1, beyond the empty state in a3.
- **Effort:** medium.
- **Depends on:** A handful of real dates.
- **Risk:** A count must never read as a target ([Gentler Streak](https://gentlerstories.com/gentlerstreak/)).

#### b3. A "keep it a surprise" mode (after login)

- **What it is:** One person locks in. The other phone shows only hints until the reveal.
- **Who does it well:** [Mystery](https://seattlerefined.com/lifestyle/new-mystery-app-plans-date-night-for-you-but-keeps-it-a-secret) revealed each place on approach. [DateMore](https://apps.apple.com/us/app/id6756402865) hides a surprise date's details.
- **Why it matters on a weeknight:** The Mystery writer valued not having to choose.
- **In Date Jar:** A switch on tonight's plan. The partner sees "Tonight: a surprise. Outside, bring a layer."
- **Answers:** The late-reveal opportunity.
- **Effort:** medium.
- **Depends on:** Milestone 6, since it needs two phones.
- **Risk:** It removes the shared draw and the one-reroll-each fairness.

#### b4. Opt-in reminders (after login)

- **What it is:** A notification to rate last night, only if switched on.
- **Who does it well:** [Cupla](https://apps.apple.com/us/app/cupla/id1557764033) nudges only against a goal the couple set themselves.
- **Why it matters on a weeknight:** iOS allows notifications for installed web apps, free ([WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)).
- **In Date Jar:** A "Remind us" switch in Settings. Permission is asked from that tap, never on launch.
- **Answers:** An opportunity, not a gap.
- **Effort:** medium.
- **Depends on:** Milestone 6.
- **Risk:** Nagging is a named deceptive pattern ([deceptive.design](https://www.deceptive.design/types/nagging)), and the home screen already asks for the rating.

### (c) Ideas for milestones 6 to 8

#### c1. Decide now, nothing to build yet: sign in with a typed code

- **What it is:** Milestone 6 signs in with a short code typed into the installed app, not a magic link (a sign-in link sent by email). One shared household, so there is nothing to pair.
- **Who does it well:** [DateMore](https://apps.apple.com/us/app/id6756402865) pairs in one tap from a link, but that cannot work here.
- **Why it matters on a weeknight:** On iPhone an emailed link opens Safari, and the installed app shares no storage with Safari ([WebKit, Safari 17.2](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/), [firt.dev](https://firt.dev/notes/pwa-ios/)). Pairing and sync failures are about 16 percent of low-star complaints in one analysis of couples apps ([Unstar](https://unstar.app/blog/paired-lasting-love-nudge-evergreen-cupla-couples-apps-ranked-2026), no sample size given).
- **In Date Jar:** Settings gains "Sign in": type an email, tap "Send code", type the code.
- **Answers:** The shared history both phones need.
- **Effort:** small (a decision, and one line in the plan, which says magic link today).
- **Depends on:** A check of the login service's side (code emails, free-tier limits), which the notes did not cover.
- **Risk:** Slow or missing code emails.

#### c2. After milestone 6: offline cache, first-run names and launch images

- **What it is:** Three app-shell extras, held back on purpose.
- **Who does it well:** [Chwazi](https://apps.apple.com/us/app/id689674978) works fully offline. Apple's rule is to launch instantly ([Apple, Launching](https://developer.apple.com/design/human-interface-guidelines/launching.md)).
- **Why it matters on a weeknight:** The app opens at once, even on a weak signal.
- **In Date Jar:** An offline copy of the app's shell, a first-run sheet for the two names and home, launch images that match the first screen, and a "Tap Share, then Add to Home Screen" card shown only in Safari.
- **Answers:** D4, B6, E2, and the rest of D3.
- **Effort:** medium.
- **Depends on:** Milestone 6. Launch images need the `apple-touch-startup-image` links and an extra tag ([firt.dev](https://firt.dev/notes/pwa-ios/)).
- **Risk:** A cache can serve a stale catalog and bring back a pruned event, which is the plan's "ruined night" case. Names kept on the phone get replaced by login. Blake can set both names in Settings today, with no code change.

#### c3. Milestone 7: Swipe together that never dead-ends, and a shared log

- **What it is:** A short shared deck where only mutual yeses cross between phones. Then each locked-in date becomes a log entry that either person can add notes and private photos to.
- **Who does it well:** [Couplet](https://apps.apple.com/us/app/-/id1593016036) shows a partner only the mutual likes. [Where2Eat](https://apps.apple.com/us/app/id6757765189) has a fallback when nothing matches. [Google Maps](https://support.google.com/maps/answer/7280933) shows who added each note in a shared list.
- **Why it matters on a weeknight:** The failures are documented: one match in about 40 ([Couchers](https://apps.apple.com/us/app/couchers/id1513792137)) and a deck that ran dry after about 10 ([Tenders](https://apps.apple.com/us/app/-/id1606224787)).
- **In Date Jar:** A deck of 10 to 20 cards in the same order on both phones (an inference from those complaints). With no match, the end screen says "No overlap this round" and offers a "Surprise us" from what either person liked, without showing who liked what (an inference). "Never" gets an undo. Tonight's plan gains "Add a note" and "Add a photo".
- **Answers:** The plan's Swipe together and shared date log.
- **Effort:** large.
- **Depends on:** Login, and the four real date nights first.
- **Risk:** Privacy: every photo must need a login to load. No source documents a good match moment. Never repeat a card.

#### c4. Milestone 8: openings and closures that feed the picker

- **What it is:** New restaurants get a "New this month" mark and a boost. Closures flag places for a check by hand.
- **Who does it well:** [Resy](https://blog.resy.com/the-hit-list/sf-restaurants-oct-2026/) marks what is new on its list each month. [The Oaklandside's Nosh feed](https://oaklandside.org/category/nosh/feed/) tags "New Restaurants" and "Restaurant Closures".
- **Why it matters on a weeknight:** Repetition is about 22 percent of low-star complaints in couples apps ([Unstar](https://unstar.app/blog/paired-lasting-love-nudge-evergreen-cupla-couples-apps-ranked-2026)). A closed restaurant costs the night.
- **In Date Jar:** No new screen. An opening is a normal card with a "New this month" tag. A closure story marks a place for review, and a person confirms before anything changes.
- **Answers:** The plan's openings milestone and its "catalog rot" worry.
- **Effort:** medium.
- **Depends on:** The Nosh feed must first pass the robots.txt check (the site's rules for automated readers) for our User-Agent, the name our fetcher gives. The plan records that a different Nosh address was refused.
- **Risk:** Matching a closure to the wrong place. Thin facts for a place that opened last week.

### (d) Rejected, and why (so we do not revisit them)

- **Streaks, daily questions, badges and lock-screen countdowns.** [Candle](https://apps.apple.com/us/app/6743355635) sells a streak repair for $2.99, [Beli](https://apps.apple.com/us/app/beli/id1478375386) one for $0.99, and [Flamme](https://apps.apple.com/app/id1583601044) puts a streak countdown on the lock screen. Out: engagement pressure breaks the constraints.
- **Long spins, fake "thinking" waits, and a hint stage before the reveal.** The wheel code defaults to 10 seconds ([config file](https://raw.githubusercontent.com/momander/wheel-spinner/master/static/WheelConfig.js)). Out: [Apple](https://developer.apple.com/design/human-interface-guidelines/motion.md) says not to make people wait on animation, and the pick is instant.
- **Haptics on the reveal, and shake to draw.** Out: iOS has no web vibration, the workaround is reported patched ([ios-haptics README](https://unpkg.com/ios-haptics@3.1.1/README.md)), and a shake needs a motion permission prompt ([Software Mansion](https://swmansion.com/blog/haptic-feedback-on-the-web-why-the-web-deliberately-refuses-to-be-as-tactile-as-native-apps)).
- **Embedded maps.** [Apple's web maps](https://developer.apple.com/maps/web/) need a paid developer membership (about $99 a year, from memory, over budget). [OpenStreetMap tiles](https://operations.osmfoundation.org/policies/tiles/) are free but forbid pre-caching. The Maps link does the job.
- **Photos of places, and AI pictures of them.** [Cupple](https://apps.apple.com/us/app/-/id6757566178) leans on venue photos. Out: rights, and a made-up picture of a real place is an invented fact (an inference from the house rule).
- **Ranking past dates against each other.** Out: Beli's ranking forces unlike things to compete and marks down cheap places ([Daily Trojan](https://dailytrojan.com/2026/01/30/conspicuous-consumption-plagues-beli/)).
- **Animated 3D objects, live shaders and imitation Liquid Glass.** Out: [Rive](https://rive.app/pricing) costs $9 per seat per month to remove its splash screen, shaders carry an unmeasured battery cost, and [Apple's own rule](https://developer.apple.com/design/human-interface-guidelines/materials.md) keeps glass out of the content layer.
- **Sound, applause and confetti.** Out: 50 to 60 percent of phones are in a silent mode ([The Sound of Software](https://notbor.ing/words/the-sound-of-software)). A quiet sound, off by default, could be a later experiment.
- **More rerolls, a reroll setting, paid rerolls or a countdown timer.** [Shake N Date](https://apps.apple.com/au/app/shake-n-date/id1546058020) listed paid reshakes. Out: changeable choices satisfy less, even though people ask for them ([Gilbert and Ebert 2002](https://gwern.net/doc/psychology/2002-gilbert.pdf)).
- **Leading the card with the catalog tip.** In the first draft, after [The Infatuation's](https://www.theinfatuation.com/san-francisco/guides/the-best-oakland-restaurants-and-bars) verdict-first cards. Out: the code check found the tips are logistics, not reasons to go.
- **A server-made calendar file, and a "checked" date on events.** Out: the first would expose the plan, and the second would be an invented fact. [Resy's](https://blog.resy.com/the-hit-list/sf-restaurants-oct-2026/) stamp works because someone did check the list.

## 6. Do these five next

**What the skeptic pass changed.** A second pass tested the first draft's top five against the code. The order changed: truth now comes before theater. The staged reveal was deferred. "Lead with the tip" was dropped. The app-shell item shrank to a phone test plus two small guards. Richness without photos left the top five.

1. **Make every card true (a1).**
   - *The case:* B1 can put a false line on a card, and B4 puts a time on the calendar that no source gave. Both break the app's first rule today.
   - *Strongest argument against:* The first draft's fix would have swapped a wrong line for an off-topic one, because the tips are about hours and prices. Hiding the line leaves some cards barer.
   - *How it was narrowed:* A reason shows only when the picker has a real one. The tip stays where it is. "Checked" dates are for places only.
2. **Test the handoffs on Blake's iPhone, and fix only what is broken (a2).**
   - *The case:* E1 and D3. The calendar handoff is the biggest unverified item in the notes ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share) does not list calendar files as shareable), and it sits at the moment of commitment.
   - *Strongest argument against:* The first draft bundled an offline cache, launch images and a first-run step, all built on guesses. A cache can resurface a pruned event. Names can already be set in Settings.
   - *How it was narrowed:* A test on the real phone, then two small guards (a minimum top gap, a matching launch color). The calendar file stays on the phone. The rest moved to c2.
3. **One layout and state pass, built around a pinned action bar (a3).**
   - *The case:* A3 is the one defect in the big moment that was actually observed, and C5 hides Map two taps and a scroll away.
   - *Strongest argument against:* It is a bundle of nine changes and can sprawl. The handoff version of "Show me 3" and the keepsake version of Our dates are untested ideas.
   - *How it was narrowed:* Everything in it is a known fix. The handoff and the keepsake wait for real use (b1, b2).
4. **Make "Lock it in" land (a4).**
   - *The case:* A5 and B7. The evidence on final choices ([Gilbert and Ebert 2002](https://gwern.net/doc/psychology/2002-gilbert.pdf)) and on endings ([peak-end meta-analysis](https://ideas.repec.org/a/eee/jobhdp/v170y2022ics0749597822000334.html)) is the strongest in this report.
   - *Strongest argument against:* It is the ending, not the peak, so it should not get the biggest show. The first draft's leave-by time would have been invented, and its Calendar button rests on an unproven handoff.
   - *How it was narrowed:* Real times only. No confetti. Calendar joins after pick 2. It was first in the first draft and is fourth here, because it displays what picks 1 to 3 correct.
5. **The reveal, carefully (a5).**
   - *The case:* A2 now, and perhaps A1. Every benchmark app has one signature moment ([(Not Boring)](https://developer.apple.com/news/?id=9ab1g4r3)), and this is Date Jar's.
   - *Strongest argument against:* A1 and A2 were read from code and never watched. Today's reveal is already fast, tasteful and interruptible. No source supports a staged wait on an instant pick, and the hints would repeat what is already on screen.
   - *How it was narrowed:* Only the lighter reroll is built now. The rest waits for a look on a real phone. No hint stage, no haptics.

After the five: stop, and use it for four real date nights, as the plan says. The audit's other small fixes are not a pick of their own. They sit in picks 1 and 3.

## 7. Premium-feel checklist for Date Jar

Status comes from the audit and the code check. "Not checked on a real phone" means neither could tell.

| Item | Status | Note | Source |
|---|---|---|---|
| **The reveal moment** | | | |
| Tapping "Surprise us" shows a pressed state at once | Done | every control scales down over 140ms (read from code) | [WWDC18](https://developer.apple.com/videos/play/wwdc2018/803/) |
| A first draw feels like a draw, not a page change | Partly done | A1: 340ms entrance, no jar; read from code, not checked on a real phone | [(Not Boring)](https://notbor.ing/words/the-most-satisfying-checkbox) |
| A reroll is visibly lighter and quicker than a first draw | Missing | A2: same entrance for both (read from code) | [Apple, Motion](https://developer.apple.com/design/human-interface-guidelines/motion.md) |
| Reroll pills and "Lock it in" stay in one place for every idea | Missing | A3: pills moved on each draw, a tap missed (observed) | [WWDC18](https://developer.apple.com/videos/play/wwdc2018/803/) |
| When both rerolls are used, the card says so in words | Missing | A4: two grey pills only | [Apple, Feedback](https://developer.apple.com/design/human-interface-guidelines/feedback.md) |
| Map is one tap from the card | Missing | C5: below the fold of the details sheet | [Fever](https://feverup.com/m/470905) |
| "Lock it in" ends on a confirmed plan on the home screen, not a toast | Missing | A5: toast over the header, headline unchanged | [NN/g](https://www.nngroup.com/articles/peak-end-rule/) |
| **Motion and interruptibility** | | | |
| Motion can be interrupted, and exits are faster than entrances | Done | CSS transitions with `@starting-style`, no keyframes; 140ms out, 340ms in | [Emil Kowalski](https://emilkowal.ski/ui/building-a-toast-component) |
| Sheets use the iOS-style curve and follow the finger one to one | Done | Base UI Drawer, 450ms, `cubic-bezier(0.32, 0.72, 0, 1)` | [Emil Kowalski](https://emilkowal.ski/ui/building-a-drawer-component) |
| **Typography** | | | |
| Serif headlines with optical sizing, system font for controls, nothing under 11px | Done | Instrument Serif, slanted, since 2026-12-12 (Newsreader with optical sizing before that); sizes in rem; smallest is 12px | [Apple, Typography](https://developer.apple.com/design/human-interface-guidelines/typography.md) |
| No lone words or clipped lines at 375px wide | Missing | C1 filter pill, C2 weather strip | [Vercel](https://vercel.com/design/guidelines) |
| **Color and depth** | | | |
| All text meets 4.5 to 1 contrast | Done | lowest noted in the CSS is 5.2 to 1 | [WCAG](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) |
| No glass or blur on content, and the dark theme is declared | Done | no translucent surfaces; `color-scheme: dark`; theme color set | [Apple, Materials](https://developer.apple.com/design/human-interface-guidelines/materials.md) |
| Raised surfaces are lighter than the page | Partly done | dark panel with one large shadow; not checked on a real phone | [Apple, Dark Mode](https://developer.apple.com/design/human-interface-guidelines/dark-mode.md) |
| Each group of kinds has an emblem, not color alone | Missing | C4: color but no icon | [Copilot Money](https://www.copilot.money/changelog) |
| The home screen has an identity beyond a glow | Missing | C3: dead zone, 20px jar | [TechCrunch](https://techcrunch.com/2021/06/07/apple-finally-updates-its-weather-app-with-dynamic-backgrounds-maps-and-way-more-data/) |
| **Loading, empty and error states** | | | |
| Empty states name what is missing and offer one action | Partly done | D1: one line of text, no button | [NN/g](https://www.nngroup.com/articles/empty-state-interface-design/) |
| Every destructive action has undo | Partly done | "Never again" has undo; "Cancel it" does not (D2) | [Vercel](https://vercel.com/design/guidelines) |
| Unknown facts use one quiet pattern | Missing | B5: amber box plus several hedges | [Apple, Writing](https://developer.apple.com/design/human-interface-guidelines/writing.md) |
| Rating a date is acknowledged | Missing | A6: three choices, then nothing | [Apple, Feedback](https://developer.apple.com/design/human-interface-guidelines/feedback.md) |
| **Copy voice** | | | |
| Plain words, verbs on buttons, no dashes | Done | listed as already good | [Apple, Writing](https://developer.apple.com/design/human-interface-guidelines/writing.md) |
| The reason line shows a true reason, or is hidden | Missing | B1: falls back to the kind blurb in `lib/picker/score.ts`; B2 | [The Infatuation](https://www.theinfatuation.com/ratings-explainer) |
| No time appears that the source did not give | Missing | B4: `lib/picker/links.ts` always writes the internal start | [Resy](https://blog.resy.com/the-hit-list/sf-restaurants-oct-2026/) |
| The home headline changes with state | Missing | B7: same question when a date is locked in | [Flighty](https://developer.apple.com/news/?id=970ncww4) |
| No placeholder names or raw values on screen | Missing | B6 "You" and "Partner"; B8 raw date | [Michelin](https://guide.michelin.com/us/en/california/oakland/restaurant/commis) |
| Paid listings can be dropped or marked | Missing | label stripped in `pipeline/run.ts`; no live events to observe | [Funcheap feed](https://feeds.feedburner.com/funcheapsf_recent_added_events/) |
| **Icon and splash** | | | |
| The icon is one simple shape with no text | Done | jar with a heart | [Apple, App icons](https://developer.apple.com/design/human-interface-guidelines/app-icons.md) |
| Launch shows the app's own background, with no blank or white frame | Partly done | theme color set, no launch image (D3); not checked on a real phone | [Apple, Launching](https://developer.apple.com/design/human-interface-guidelines/launching.md) |
| The top edge is safe from the iOS status bar bug | Partly done | safe-area padding exists; minimum gap not checked on a real phone | [WebKit bug 301994](https://bugs.webkit.org/show_bug.cgi?id=301994) |
| **The add-to-home-screen moment** | | | |
| Install help shows only in Safari and can be dismissed | Missing | E2: no guidance | [web.dev](https://web.dev/learn/pwa/installation-prompt) |
| "Add to calendar" works from the home-screen app | Partly done | E1: in-page download; not checked on a real phone | [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share) |
| **Speed** | | | |
| The idea is readable within half a second, and motion ends within a second | Done | 150ms fade, 340ms card, 35ms stagger | [NN/g](https://www.nngroup.com/articles/response-times-3-important-limits/) |
| The app shell is cached, so launch is instant and works offline | Missing | D4: no service worker | [web.dev](https://web.dev/learn/pwa/caching) |
| **Accessibility** | | | |
| Tap targets are at least 44px | Done | 2.75rem on buttons, labels and pills | [Apple, Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility.md) |
| Reduced motion and higher contrast settings are honored | Done | travel removed, fades kept; `prefers-contrast: more` handled | [web.dev](https://web.dev/articles/prefers-reduced-motion) |
| Raising the iPhone's text size enlarges the app's text | Partly done | rem sizes, but no `-apple-system-body` opt-in; not checked on a real phone | [Adrian Roselli](https://adrianroselli.com/2026/02/honoring-mobile-os-text-size.html) |
| Nothing the person must act on sits in a timed toast | Missing | A5: "Add to calendar" lives in a 6 second toast | [Apple, Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility.md) |

## 8. Sources

Every link used above, by research track. The first-hand audit and the later code check have no links. They describe the live app and its code on December 10, 2026.

**Couples and date-idea apps**

- [DateMore](https://apps.apple.com/us/app/id6756402865)
- [Mystery, Seattle Refined](https://seattlerefined.com/lifestyle/new-mystery-app-plans-date-night-for-you-but-keeps-it-a-secret)
- [The Adventure Challenge](https://www.theadventurechallenge.com/pages/home)
- [The Adventure Challenge, Reviewed](https://reviewed.com/health/content/adventure-challenge-review)
- [Paired, The Quality Edit](https://www.thequalityedit.com/articles/paired-app-review)
- [Low-star review analysis, Unstar](https://unstar.app/blog/paired-lasting-love-nudge-evergreen-cupla-couples-apps-ranked-2026)
- [Couplet](https://apps.apple.com/us/app/-/id1593016036)
- [WeDo](https://apps.apple.com/us/app/-/id6757436887)
- [Official, TechCrunch](https://techcrunch.com/2025/02/19/bumble-sunsets-fruitz-and-official-as-it-looks-to-cut-costs)
- [Cobble, DatingScout](https://www.datingscout.com/cobble/review)
- [Cupla](https://apps.apple.com/us/app/cupla/id1557764033)
- [Flamme](https://apps.apple.com/app/id1583601044)
- [Candle](https://apps.apple.com/us/app/6743355635)
- [Evergreen](https://apps.apple.com/us/app/evergreen-relationship-growth/id1573360122)
- [Agapé](https://apps.apple.com/app/id1507907556)
- [Lovewick](https://apps.apple.com/us/app/id1516199115)
- [Between, JustUseApp](https://justuseapp.com/en/app/458035189/between-the-app-couples-love/reviews)
- [Cupple](https://apps.apple.com/us/app/-/id6757566178)
- [TwoTonight](https://apps.apple.com/app/twotonight/id6764087233)
- [Dateful](https://apps.apple.com/app/id6768337441)
- [Best Date Ever](https://apps.apple.com/us/app/-/id6748460083)

**Help-us-decide tools, and research on reveals and commitment**

- [Wheel of Names, FAQ](https://wheelofnames.com/faq)
- [Open-source wheel config](https://raw.githubusercontent.com/momander/wheel-spinner/master/static/WheelConfig.js)
- [Chwazi](https://apps.apple.com/us/app/id689674978)
- [Date Jar: Couples Dating Ideas](https://apps.apple.com/us/app/id6751650628)
- [Shake N Date](https://apps.apple.com/au/app/shake-n-date/id1546058020)
- [Where2Eat](https://apps.apple.com/us/app/id6757765189)
- [Unforkd](https://apps.apple.com/us/app/unforkd/id6760378149)
- [Couchers](https://apps.apple.com/us/app/couchers/id1513792137)
- [Tenders](https://apps.apple.com/us/app/-/id1606224787)
- [Tiny Decisions](https://apps.apple.com/us/app/tiny-decisions-spin-wheel/id1338769645)
- [Tonight's Date](https://apps.apple.com/ph/app/tonights-date/id6758588466)
- [Matched](https://apps.apple.com/us/app/-/id1623287922)
- [Swatched, Product Hunt](https://www.producthunt.com/products/swatched/reviews)
- [Dinder, Product Hunt](https://www.producthunt.com/products/dinder)
- [Gilbert and Ebert 2002](https://gwern.net/doc/psychology/2002-gilbert.pdf)
- [Peak-end meta-analysis, abstract](https://ideas.repec.org/a/eee/jobhdp/v170y2022ics0749597822000334.html)
- [Labor illusion, abstract](https://ideas.repec.org/a/inm/ormnsc/v57y2011i9p1564-1579.html)
- [Overwatch and Halo 5 reveals, Kotaku](https://kotaku.com/why-opening-loot-boxes-feels-like-christmas-according-1793446800)
- [The 5-2-1 method, MEL Magazine](https://melmagazine.com/en-us/story/where-do-you-want-to-eat-solutions)
- [Web haptics, Software Mansion](https://swmansion.com/blog/haptic-feedback-on-the-web-why-the-web-deliberately-refuses-to-be-as-tactile-as-native-apps)

**Local discovery**

- [The Infatuation, Oakland guide](https://www.theinfatuation.com/san-francisco/guides/the-best-oakland-restaurants-and-bars)
- [The Infatuation, ratings explainer](https://www.theinfatuation.com/ratings-explainer)
- [Resy Hit List, October 2026](https://blog.resy.com/the-hit-list/sf-restaurants-oct-2026/)
- [Resy, App Store](https://apps.apple.com/us/app/resy/id866163372)
- [Fever, event page](https://feverup.com/m/470905)
- [Beli, App Store](https://apps.apple.com/us/app/beli/id1478375386)
- [Beli, Daily Trojan](https://dailytrojan.com/2026/01/30/conspicuous-consumption-plagues-beli/)
- [Funcheap, feed](https://feeds.feedburner.com/funcheapsf_recent_added_events/)
- [Funcheap, event page](https://sf.funcheap.com/walnut-creek-on-ice-til-jan-18-2027/)
- [Michelin Guide, Commis](https://guide.michelin.com/us/en/california/oakland/restaurant/commis)
- [Tock and Resy, Restaurant Business (search summary only)](https://restaurantbusinessonline.com/technology/reservation-services-resy-tock-are-merging)
- [Eventbrite, API reference](https://www.eventbrite.com/platform/api)
- [Time Out, Oakland list](https://www.timeout.com/oakland/things-to-do/best-things-to-do-in-oakland)
- [Atlas Obscura, App Store](https://apps.apple.com/us/app/id1563250221)
- [AllTrails, App Store](https://apps.apple.com/us/app/alltrails-hike-bike-run/id405075943)
- [DoTheBay, About (not opened)](https://dothebay.com/p/about)
- [Google Maps lists, Help](https://support.google.com/maps/answer/7280933)
- [The Oaklandside, Nosh feed](https://oaklandside.org/category/nosh/feed/)
- [Apple Maps for the web](https://developer.apple.com/maps/web/)
- [OpenStreetMap tile policy](https://operations.osmfoundation.org/policies/tiles/)

**Craft benchmarks**

- [Things 3, SlashGear](https://www.slashgear.com/2338985/apple-2026-mac-app-of-year-award-winner/)
- [Things 3, MacStories](https://www.macstories.net/reviews/things-3-beauty-and-delight-in-a-task-manager/)
- [Flighty, Apple Behind the Design](https://developer.apple.com/news/?id=970ncww4)
- [Flighty, pricing](https://flighty.com/pricing)
- [(Not Boring), Apple Behind the Design](https://developer.apple.com/news/?id=9ab1g4r3)
- [(Not Boring), checkbox essay](https://notbor.ing/words/the-most-satisfying-checkbox)
- [(Not Boring), The Sound of Software](https://notbor.ing/words/the-sound-of-software)
- [Apple Invites, Apple Newsroom](https://www.apple.com/newsroom/2025/02/introducing-apple-invites-a-new-app-that-brings-people-together/)
- [Apple Design Awards 2024](https://developer.apple.com/design/awards/2024/)
- [Gentler Streak, site](https://gentlerstories.com/gentlerstreak/)
- [Gentler Streak, Apple Behind the Design](https://developer.apple.com/news/?id=3m0ht22s)
- [Family, Cointelegraph](https://cointelegraph.com/news/aave-shuts-down-avara-family-wallet-refocus-defi)
- [Family Values, essay](https://benji.org/family-values)
- [Amie, Carly blog](https://www.usecarly.com/blog/what-happened-to-amie/)
- [Apple Weather, TechCrunch](https://techcrunch.com/2021/06/07/apple-finally-updates-its-weather-app-with-dynamic-backgrounds-maps-and-way-more-data/)
- [Copilot Money, changelog](https://www.copilot.money/changelog)
- [Airbnb icons, One Thing](https://onethingnewsletter.substack.com/p/airbnbs-relaunch-and-the-texture)
- [Rive, pricing](https://rive.app/pricing)
- [Paper Shaders](https://github.com/paper-design/shaders)
- [Emil Kowalski, choreography rules](https://raw.githubusercontent.com/emilkowalski/skills/main/skills/choreograph/SKILL.md)
- [Emil Kowalski, toast component](https://emilkowal.ski/ui/building-a-toast-component)
- [Emil Kowalski, drawer component](https://emilkowal.ski/ui/building-a-drawer-component)
- [Apple, Designing Fluid Interfaces (WWDC18)](https://developer.apple.com/videos/play/wwdc2018/803/)
- [Nagging, deceptive.design](https://www.deceptive.design/types/nagging)
- [ios-haptics README](https://unpkg.com/ios-haptics@3.1.1/README.md)

**iPhone home-screen web app capabilities**

- [Apple developer releases](https://developer.apple.com/news/releases/)
- [WebKit, Safari 27.2](https://webkit.org/blog/18515/webkit-features-for-safari-27-2/)
- [Safari 27.3 beta notes](https://developer.apple.com/documentation/safari-release-notes/safari-27_3-release-notes.md)
- [Safari 26.2 notes](https://developer.apple.com/documentation/safari-release-notes/safari-26_2-release-notes.md)
- [Safari 18.0 notes](https://developer.apple.com/documentation/safari-release-notes/safari-18-release-notes.md)
- [WebKit, Safari 26.0](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/)
- [WebKit, Safari 17.5](https://webkit.org/blog/15383/webkit-features-in-safari-17-5/)
- [WebKit, Safari 17.2](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/)
- [WebKit, web push](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)
- [WebKit, storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/)
- [firt.dev, iOS compatibility table](https://firt.dev/notes/pwa-ios/)
- [firt.dev, iOS 12.2](https://firt.dev/ios-12.2/)
- [Apple archive, Configuring Web Applications](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/ConfiguringWebApplications/ConfiguringWebApplications.html)
- [web.dev, Enhancements](https://web.dev/learn/pwa/enhancements)
- [web.dev, Installation prompt](https://web.dev/learn/pwa/installation-prompt)
- [MDN, Navigator.share](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share)
- [WebKit bug 301994, status bar](https://bugs.webkit.org/show_bug.cgi?id=301994)
- [WebKit bug 272226, frame rate](https://bugs.webkit.org/show_bug.cgi?id=272226)
- [WebKit bug 237322, silent switch](https://bugs.webkit.org/show_bug.cgi?id=237322)
- [WebKit bug 216918, downloads (search snippet only)](https://auto-bugs.webkit.org/show_bug.cgi?id=216918)
- [Adrian Roselli, OS text size](https://adrianroselli.com/2026/02/honoring-mobile-os-text-size.html)
- [caniuse, text scale (search snippet only)](https://caniuse.com/wf-meta-text-scale)

**Premium craft guidance**

- [Apple, Principles of great design (WWDC26)](https://developer.apple.com/videos/play/wwdc2026/250/)
- [Apple, Motion](https://developer.apple.com/design/human-interface-guidelines/motion.md)
- [Apple, Writing](https://developer.apple.com/design/human-interface-guidelines/writing.md)
- [Apple, Feedback](https://developer.apple.com/design/human-interface-guidelines/feedback.md)
- [Apple, Dark Mode](https://developer.apple.com/design/human-interface-guidelines/dark-mode.md)
- [Apple, Materials](https://developer.apple.com/design/human-interface-guidelines/materials.md)
- [Apple, Typography](https://developer.apple.com/design/human-interface-guidelines/typography.md)
- [Apple, Launching](https://developer.apple.com/design/human-interface-guidelines/launching.md)
- [Apple, App icons](https://developer.apple.com/design/human-interface-guidelines/app-icons.md)
- [Apple, Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility.md)
- [NN/g, peak-end rule](https://www.nngroup.com/articles/peak-end-rule/)
- [NN/g, animation duration](https://www.nngroup.com/articles/animation-duration/)
- [NN/g, response times](https://www.nngroup.com/articles/response-times-3-important-limits/)
- [NN/g, empty states](https://www.nngroup.com/articles/empty-state-interface-design/)
- [Vercel, Web Interface Guidelines](https://vercel.com/design/guidelines)
- [Rauno Freiberg, Web Interface Guidelines](https://interfaces.rauno.me/)
- [WCAG, contrast minimum](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)
- [web.dev, Caching](https://web.dev/learn/pwa/caching)
- [web.dev, prefers-reduced-motion](https://web.dev/articles/prefers-reduced-motion)

**Could not be checked**

- Blocked or unreadable: Reddit, the Atlas Obscura site, AllTrails trail pages, DoTheBay, Eater, Resy venue pages, Google Play listings, and the full labor illusion paper (abstract only).
- From memory in the notes, not verified: the $99 a year Apple developer fee, and the link between Wheel of Names and the open-source wheel code.
- Could not be observed: event cards (the events file was empty), and how the reveal looks in motion (the test browser was in the background).
- Needs a test on a real iPhone: "Add to calendar" from the home-screen app, the Map link and the return to the card, the launch frame, the top edge and status bar bug (again after iOS 27.3), press feedback and frame rate, and larger text.
