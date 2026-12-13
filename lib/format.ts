// Words for the numbers on a card. Every estimate says "about". What could not
// be confirmed is named once, in one quiet line (unconfirmedText), not hedged
// inside each fact.
//
// Prices (Blake, 2026-12-11): only a price that is really there is shown. When
// a listing gives none, the card says nothing about cost and the details say
// "not listed": no "usually $40 to $100" guessed from the kind of date. And a
// price is said in the fewest honest words (priceText): a range only when it
// is tight.
import { dayLabel, formatClock, holidayOn, monthDay, weekdayName, weekdayOf } from "./picker/time";
import type { Pairing } from "./picker/pair";
import type { Candidate, DateEntry, Scored } from "./picker/types";

const usd = (n: number) => `$${Math.round(n)}`;

/** A hike in one line, from what its park states: "Brushy Peak Loop · 4.5 mile loop · 700 ft climb". */
export function trailLine(trail: { route: string; miles?: number | null; climbFt?: number | null; shape?: "loop" | "out-and-back" | "one-way" | null } | null | undefined): string | null {
  if (!trail) return null;
  const far =
    trail.miles == null
      ? trail.shape === "loop"
        ? "loop"
        : null
      : trail.shape === "loop"
        ? `${trail.miles} mile loop`
        : trail.shape === "out-and-back"
          ? `${trail.miles} miles out and back`
          : trail.shape === "one-way"
            ? `${trail.miles} miles one way`
            : `${trail.miles} miles`;
  return [trail.route, far, trail.climbFt ? `${trail.climbFt.toLocaleString("en-US")} ft climb` : null].filter(Boolean).join(" · ");
}

export function rangeText(range: [number, number]): string {
  const lo = Math.round(range[0]);
  const hi = Math.round(range[1]);
  if (hi === 0) return "Free";
  if (lo === hi) return `about ${usd(lo)}`;
  if (lo === 0) return `free to about ${usd(hi)}`;
  return `about ${usd(lo)} to ${usd(hi)}`;
}

/** A figure people would say: to the nearest $5, or $10 once it is over $100. */
const rounded = (n: number) => (n < 100 ? Math.round(n / 5) * 5 : Math.round(n / 10) * 10);

/**
 * A price in the fewest honest words, for two.
 *
 * "listed" is a price a listing states (tickets): exact figures, and when the
 * tiers spread wide (members $25, VIP $60) the low end with "from", the way
 * ticket sellers say it. "usual" is what a place tends to run (a dinner, a
 * tasting): always "about", and a wide spread becomes its middle figure
 * instead of a range that says little.
 */
export function priceText(range: [number, number], kind: "listed" | "usual"): string {
  const lo = Math.round(range[0]);
  const hi = Math.round(range[1]);
  if (hi === 0) return "Free";
  const about = kind === "usual" ? "about " : "";
  if (lo === hi) return `${about}${usd(lo)}`;
  if (lo === 0) return kind === "listed" ? `free to ${usd(hi)}` : `up to about ${usd(hi)}`;
  const tight = hi <= lo * 1.5 || hi - lo <= 15;
  if (tight) return `${about}${usd(lo)} to ${usd(hi)}`;
  return kind === "listed" ? `from ${usd(lo)}` : `about ${usd(rounded((lo + hi) / 2))}`;
}

/** Whether a candidate's price is a listing's own figure (an event's tickets) or what a place tends to run. */
export const priceKind = (c: Candidate): "listed" | "usual" =>
  (c.type === "event" || c.type === "recurring" || c.type === "annual") && !c.cost.food && c.cost.toll + c.cost.parking === 0 ? "listed" : "usual";

/** "$50 for two", "From $50 for two", "About $70 for two". Null when the listing gives no price: then nothing is said. */
export function costText(c: Candidate): string | null {
  if (c.cost.activity === null) return null;
  const extras = c.cost.toll + c.cost.parking;
  // A free museum across the bay still costs the bridge and a parking spot.
  if (c.cost.activity[1] === 0 && !c.cost.food && extras > 0) return `Free, plus about ${usd(extras)} toll and parking`;
  const t = priceText(c.cost.total, priceKind(c));
  if (t === "Free") return "Free";
  return `${capitalize(t)} for two`;
}

export function whereText(c: Candidate): string {
  if (!c.place) return c.kind.group === "home" ? "At home" : "Starts at your nearest BART station";
  if (c.driveMin === null) return c.place.label;
  return `${c.place.label}, about ${c.driveMin} min drive${c.crossesBay ? " over the bridge" : ""}`;
}

/** The part of the day an idea without a clock time is suggested for. */
function partOf(c: Candidate) {
  return c.part ?? (c.suggestedStart >= 17 * 60 ? "evening" : c.suggestedStart >= 14 * 60 ? "afternoon" : c.suggestedStart >= 11 * 60 ? "midday" : "morning");
}

/** A clock time the card can state: the listing's start, or the note the app worked out (sunset arrive-by). */
function hasTrueTime(c: Candidate): boolean {
  return !c.flags.timeUnknown && (c.startMin !== null || (Boolean(c.timeNote) && c.part === null));
}

/**
 * Whether the card calls this an evening idea ("Tonight" when it is today).
 * Saved with a locked-in plan so the home screen says the same word.
 */
export function isEvening(c: Candidate): boolean {
  if (hasTrueTime(c)) return c.suggestedStart >= 16 * 60;
  const part = partOf(c);
  return part === "evening" || part === "night";
}

/** "Tonight", "This afternoon", "Saturday morning", "Sat, Dec 19, around midday". */
function dayPart(c: Candidate, today: string): string {
  const day = dayLabel(c.date, today);
  const part = partOf(c);
  if (c.date === today) {
    if (part === "evening" || part === "night") return "Tonight";
    return part === "midday" ? "Today, around midday" : `This ${part}`;
  }
  if (part === "midday") return `${day}, around midday`;
  if (day === "Tomorrow") return part === "night" ? "Tomorrow night" : `Tomorrow ${part}`;
  return /,/.test(day) ? `${day}, ${part === "night" ? "at night" : `in the ${part}`}` : `${day} ${part}`;
}

export function whenText(c: Candidate, today: string): string {
  if (!hasTrueTime(c)) return dayPart(c, today);
  const day = c.date === today ? (isEvening(c) ? "Tonight" : "Today") : dayLabel(c.date, today);
  if (c.startMin !== null) {
    const end = c.endMin !== null ? ` to ${formatClock(c.endMin)}` : "";
    return `${day}, ${formatClock(c.startMin)}${end}`;
  }
  return `${day}. ${c.timeNote}`;
}

const closeClock = (min: number) => (min % 1440 === 0 ? "midnight" : formatClock(min));

/**
 * The hours a place keeps on the day of the idea, from its official page:
 * "Open until 9pm" when it is today and already open by then, else
 * "Open 5pm to 9pm". Null when the hours are not known.
 */
export function openText(c: Candidate, today: string): string | null {
  if (!c.open) return null;
  if (c.open.to - c.open.from >= 1440) return "Open all day";
  if (c.date === today && c.suggestedStart >= c.open.from) return `Open until ${closeClock(c.open.to)}`;
  return `Open ${formatClock(c.open.from)} to ${closeClock(c.open.to)}`;
}

/**
 * The card says the hours only when they shape the plan: somewhere to eat or
 * drink, or anywhere that closes within four hours of the suggested start. A
 * park open until 10pm is a fact for the details sheet. An idea with its own
 * timing line (a sunset arrive-by, a listed start) keeps that line instead.
 */
export function cardOpenText(c: Candidate, today: string): string | null {
  if (!c.open || hasTrueTime(c)) return null;
  return c.kind.group === "food" || c.open.to - c.suggestedStart <= 240 ? openText(c, today) : null;
}

function listJoin(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/**
 * The one quiet line for everything the source did not confirm:
 * "Not confirmed: price and start time. Check the listing."
 * null when everything on the card came from the source.
 */
export function unconfirmedText(c: Candidate, withPrice = true): string | null {
  const items: string[] = [];
  if (c.flags.unconfirmed) items.push("this date");
  if (c.flags.timeUnknown) items.push("start time");
  if (c.flags.showsVary) items.push("what is on that night");
  if (c.flags.hoursUnknown) items.push("opening hours");
  // On a holiday a place often keeps other hours than its usual week (lib/picker/time.ts).
  else if (c.type === "spot" && c.open && holidayOn(c.date)) items.push(`hours on ${holidayOn(c.date)}`);
  // A missing price is not on this list any more: the details say "not listed" where the price would be.
  void withPrice;
  if (c.place?.approximate && !c.mapsQuery) items.push("address");
  if (items.length === 0) return null;
  const line = `Not confirmed: ${listJoin(items)}.`;
  return c.url ? `${line} Check the listing.` : line;
}

/**
 * The card's own version: only what could spoil the night (the date, the
 * start time, the opening hours, the address). A price nobody confirmed is already said by the
 * cost line ("Usually about ..."), and the details sheet still lists it.
 */
export function cardCautionText(c: Candidate): string | null {
  return unconfirmedText(c, false);
}

/** "Checked against its official page on Dec 3." Places only; the year shows once it is not this year. */
export function checkedText(c: Candidate, today: string): string | null {
  if (!c.checked) return null;
  const year = c.checked.slice(0, 4);
  return `Checked against its official page on ${monthDay(c.checked)}${year === today.slice(0, 4) ? "" : `, ${year}`}.`;
}

/**
 * Reasons for the Show me 3 list. A reason every card shares is said once,
 * above the list, instead of three times.
 */
export function listReasons(list: Scored[]): { shared: string | null; each: (string | null)[] } {
  const first = list[0]?.reason ?? null;
  if (list.length >= 2 && first !== null && list.every((c) => c.reason === first)) {
    return { shared: first, each: list.map(() => null) };
  }
  return { shared: null, each: list.map((c) => c.reason) };
}

export function durationText(minutes: number): string {
  if (minutes < 60) return `about ${minutes} min`;
  const hours = Math.round((minutes / 60) * 2) / 2;
  return `about ${hours} ${hours === 1 ? "hour" : "hours"}`;
}

export const SETTING_LABEL = { inside: "Inside", outside: "Outside", either: "Inside or out" } as const;

export function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ---- stacked dates ---------------------------------------------------------

/** "Add dinner after", "Add dinner before", "Pick up food on the way". */
export function pairOfferTitle(p: Pairing): string {
  if (p.role === "pickup") return "Pick up food on the way";
  // A second thing to do is named by its kind: "After: Comedy show".
  if (p.role === "activity") return `${p.order === "after" ? "After" : "Before"}: ${p.label}`;
  return `Add ${p.label} ${p.order}`;
}

/** "5 min walk away", "9 min drive away": between the two stops, not from home. */
export function pairGapText(p: Pairing): string {
  return `${p.gap.about ? "about " : ""}${p.gap.minutes} min ${p.gap.mode} away`;
}

/** "Divan · Modern Turkish · 9 min drive away" */
export function pairLine(p: Pairing): string {
  return [p.name, p.cuisine, p.role === "activity" ? p.timeText : null, pairGapText(p)].filter(Boolean).join(" · ");
}

/** "open until 8:45pm": the add-on is only offered when it is open at the time the two of you would arrive. */
export function pairOpenText(p: Pairing): string {
  if (p.role === "activity") return p.timeText ?? "";
  return `open until ${closeClock(p.open.to)}`;
}

/** The quiet hint on a small card that something goes with it: "+ dinner nearby". */
export function pairHint(p: Pairing): string {
  if (p.role === "activity") return "+ a second stop nearby";
  return p.role === "pickup" ? "+ food to pick up nearby" : `+ ${p.label.replace(/^an? /, "")} nearby`;
}

/** The chip for the second stop: "Dinner", "Dessert", "A drink", "Pickup". */
export function pairChip(p: Pairing): string {
  if (p.role === "activity") return p.label;
  return p.role === "pickup" ? "Pickup" : capitalize(p.label.replace(/^an? /, ""));
}

/** The two stops in the order they happen. */
export function stackedTitle(main: string, other: string, order: "before" | "after"): string {
  return order === "after" ? `${main}, then ${other}` : `${other}, then ${main}`;
}

/** Cost for both stops: "About $40 to $80 for two, in all", or "Usually ..." when either price is not from a listing. */
export function stackedCostText(c: Candidate, p: Pairing): string | null {
  const mainKnown = c.cost.activity !== null;
  const other = p.role === "pickup" ? "the food" : p.role === "activity" ? "the second stop" : p.label;
  if (mainKnown && p.costConfirmed) {
    const t = priceText([c.cost.total[0] + p.cost[0], c.cost.total[1] + p.cost[1]], "usual");
    return t === "Free" ? "Free" : `${capitalize(t)} for two, in all`;
  }
  // Only one of the two has a price: say that one, and say what it leaves out.
  if (mainKnown) return `${costText(c)}, not counting ${other}`;
  if (p.costConfirmed) return p.cost[1] === 0 ? null : `${capitalize(priceText(p.cost, "usual"))} for two for ${other}`;
  return null;
}

/** An add-on's own price for a list of options: "about $50", "Free", or nothing when it is not known. */
export function pairPriceText(p: Pairing): string | null {
  return p.costConfirmed ? priceText(p.cost, "usual") : null;
}

/** One stop of a date, as a list shows it: its name, a line about it, and the color of its number. */
export interface StopView {
  key: string;
  name: string;
  line: string | null;
  group?: DateEntry["group"];
  /** the stop's own page, and what the link to it is called */
  url?: string | null;
  urlLabel?: string;
}

/**
 * What the link to a date's own page is called. An event has an event page (tickets, prices, times);
 * a place has a website. The link is shown wherever the date is, never only inside a sheet.
 */
export function listingLabel(type: DateEntry["refType"]): string {
  return type === "spot" || type === "template" ? "Website" : "Event page";
}

/**
 * A saved plan's stops in the order they happen, each on its own. `mainLine`
 * is what the screen says under the first idea (where, and when it has a time).
 */
export function planStops(d: DateEntry, mainLine: string | null): StopView[] {
  const main: StopView = { key: "main", name: d.title, line: mainLine, group: d.group, url: d.url, urlLabel: listingLabel(d.refType) };
  if (!d.then) return [main];
  const about = [capitalize(d.then.label), d.then.where].filter(Boolean).join(" · ");
  // A second stop does not say whether it is a place or an event, so its link takes the plainer word.
  const other: StopView = { key: "then", name: d.then.title, line: about || null, group: d.then.group, url: d.then.url, urlLabel: "Website" };
  return d.then.order === "after" ? [main, other] : [other, main];
}

/** On a small card that comes with a second stop: which comes first, in a line. */
export function pairOrderLine(p: Pairing): string {
  return `${p.order === "before" ? "First" : "Then"}: ${p.name}`;
}

/** A saved plan's title in one line, with its second stop when it has one: for a calendar, a text, a screen reader. */
export function planTitle(d: DateEntry): string {
  return d.then ? stackedTitle(d.title, d.then.title, d.then.order) : d.title;
}

// ---- What's on -----------------------------------------------------------------

/** The list's time column: the listing's start, or the part of the day when it gave none. */
export function agendaTime(c: Candidate): { text: string; exact: boolean } {
  if (!c.flags.timeUnknown && c.startMin !== null) return { text: formatClock(c.startMin), exact: true };
  return { text: capitalize(partOf(c)), exact: false };
}

/** Free for certain: the listing said so and nothing else is added on. */
export function isFree(c: Candidate): boolean {
  return c.cost.activity !== null && c.cost.total[1] === 0;
}

/** Under the title: what kind of thing and where. The drive is kept apart so a long place name never pushes it off the row. */
export function agendaLine(c: Candidate, withKind = true): { main: string; drive: string | null } {
  return {
    main: [withKind ? c.kind.name : null, c.place?.label].filter(Boolean).join(" · "),
    drive: c.driveMin !== null ? `${c.driveMin} min` : null,
  };
}

/** The day a row stands for, short enough for the time column: "Today", "Sat 12". */
export function agendaDay(ymd: string, today: string): string {
  return ymd === today ? "Today" : `${weekdayName(ymd, true)} ${Number(ymd.slice(8))}`;
}

/** How a thing on several days repeats, said only as far as the list shows: "Sundays", "On 12 days". */
export function repeatWords(dates: string[]): string {
  const weekdays = new Set(dates.map((d) => weekdayOf(d)));
  return weekdays.size === 1 ? `${weekdayName(dates[0])}s` : `On ${dates.length} days`;
}
