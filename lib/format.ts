// Words for the numbers on a card. Every estimate says "about". What could not
// be confirmed is named once, in one quiet line (unconfirmedText), not hedged
// inside each fact.
import { dayLabel, formatClock, monthDay, weekdayName, weekdayOf } from "./picker/time";
import type { Pairing } from "./picker/pair";
import type { Candidate, DateEntry, Scored } from "./picker/types";

const usd = (n: number) => `$${Math.round(n)}`;

export function rangeText(range: [number, number]): string {
  const lo = Math.round(range[0]);
  const hi = Math.round(range[1]);
  if (hi === 0) return "Free";
  if (lo === hi) return `about ${usd(lo)}`;
  if (lo === 0) return `free to about ${usd(hi)}`;
  return `about ${usd(lo)} to ${usd(hi)}`;
}

/** "About $40 to $70 for two", or "Usually ..." when the listing gave no price. */
export function costText(c: Candidate): string {
  const extras = c.cost.toll + c.cost.parking;
  if (c.cost.activity === null) {
    // The listing gave no price: say what this kind of date usually runs. unconfirmedText says the rest.
    const usual = rangeText(c.cost.total);
    const lead = usual === "Free" ? "Usually free" : `Usually ${usual} for two`;
    return `${lead}${extras > 0 ? " with toll and parking" : ""}`;
  }
  // A free museum across the bay still costs the bridge and a parking spot.
  if (c.cost.activity[1] === 0 && !c.cost.food && extras > 0) return `Free, plus about ${usd(extras)} toll and parking`;
  const t = rangeText(c.cost.total);
  if (t === "Free") return "Free";
  return `${t.charAt(0).toUpperCase()}${t.slice(1)} for two`;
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
  if (withPrice && c.cost.activity === null) items.push("price");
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
export function stackedCostText(c: Candidate, p: Pairing): string {
  const total: [number, number] = [c.cost.total[0] + p.cost[0], c.cost.total[1] + p.cost[1]];
  const t = rangeText(total);
  if (t === "Free") return "Free";
  const confirmed = c.cost.activity !== null && p.costConfirmed;
  return `${confirmed ? capitalize(t) : `Usually ${t}`} for two, in all`;
}

/** A saved plan's title, with its second stop when it has one. */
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
