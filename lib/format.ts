// Words for the numbers on a card. Every estimate says "about".
import { dayLabel, formatClock } from "./picker/time";
import type { Candidate } from "./picker/types";

const usd = (n: number) => `$${Math.round(n)}`;

export function rangeText(range: [number, number]): string {
  const lo = Math.round(range[0]);
  const hi = Math.round(range[1]);
  if (hi === 0) return "Free";
  if (lo === hi) return `about ${usd(lo)}`;
  if (lo === 0) return `free to about ${usd(hi)}`;
  return `about ${usd(lo)} to ${usd(hi)}`;
}

/** "About $40 to $70 for two", or what to check when the listing gave no price. */
export function costText(c: Candidate): string {
  const extras = c.cost.toll + c.cost.parking;
  if (c.cost.activity === null) {
    // The listing gave no price: say what this kind of date usually runs, and say so.
    const usual = rangeText(c.cost.total);
    const lead = usual === "Free" ? "Usually free" : `Usually ${usual} for two`;
    return `${lead}${extras > 0 ? " with toll and parking" : ""}, check the listing`;
  }
  // A free museum across the bay still costs the bridge and a parking spot.
  if (c.cost.activity[1] === 0 && !c.cost.food && extras > 0) return `Free, plus about ${usd(extras)} toll and parking`;
  const t = rangeText(c.cost.total);
  if (t === "Free") return "Free";
  return `${t.charAt(0).toUpperCase()}${t.slice(1)} for two`;
}

export function whereText(c: Candidate): string {
  if (!c.place) return c.kind.group === "home" ? "At home" : "Starts at your nearest BART station";
  if (c.driveMin === null) return `${c.place.label} (location approximate)`;
  return `${c.place.label}, about ${c.driveMin} min drive${c.crossesBay ? " over the bridge" : ""}`;
}

/** "Tonight", "This afternoon", "Saturday morning", "Sat, Dec 19, around midday". */
function dayPart(c: Candidate, today: string): string {
  const day = dayLabel(c.date, today);
  const part = c.part ?? (c.suggestedStart >= 17 * 60 ? "evening" : c.suggestedStart >= 14 * 60 ? "afternoon" : c.suggestedStart >= 11 * 60 ? "midday" : "morning");
  if (c.date === today) {
    if (part === "evening" || part === "night") return "Tonight";
    return part === "midday" ? "Today, around midday" : `This ${part}`;
  }
  if (part === "midday") return `${day}, around midday`;
  if (day === "Tomorrow") return part === "night" ? "Tomorrow night" : `Tomorrow ${part}`;
  return /,/.test(day) ? `${day}, ${part === "night" ? "at night" : `in the ${part}`}` : `${day} ${part}`;
}

export function whenText(c: Candidate, today: string): string {
  const day = c.date === today ? (c.suggestedStart >= 16 * 60 ? "Tonight" : "Today") : dayLabel(c.date, today);
  if (c.flags.timeUnknown) return `${dayPart(c, today)}, check the listing for times`;
  if (c.startMin !== null) {
    const end = c.endMin !== null ? ` to ${formatClock(c.endMin)}` : "";
    return `${day}, ${formatClock(c.startMin)}${end}`;
  }
  if (c.timeNote && c.part === null) return `${day}. ${c.timeNote}`;
  return dayPart(c, today);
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
