// Opening hours. They come from a place's official page only (data/spots), so
// "not known" is a real answer here and is never filled in with a guess.
import type { Spot } from "../schema";

export type Hours = NonNullable<Spot["hours"]>;

interface Sun {
  sunriseMin: number;
  sunsetMin: number;
}

/** One stretch a place is open, in minutes after midnight. A close past midnight runs over 1440. */
export type OpenSpan = [open: number, close: number];

/** A clock in the data ("17:30", "24:00", "sunset", "sunset+60") as minutes after midnight. */
export function clockMin(token: string, sun: Sun): number {
  const sunWord = /^(sunrise|sunset)([+-]\d+)?$/.exec(token);
  if (sunWord) return (sunWord[1] === "sunrise" ? sun.sunriseMin : sun.sunsetMin) + Number(sunWord[2] ?? 0);
  const [h, m] = token.split(":").map(Number);
  return h * 60 + m;
}

/**
 * When a place is open on a day.
 *  - `null`: not known. No hours were recorded, or the recorded ones have run
 *    out (a seasonal row, an announced change).
 *  - `[]`: closed that day (its weekly day off, or a dated closure).
 */
export function openSpans(hours: Hours | null | undefined, ymd: string, weekday: number, sun: Sun): OpenSpan[] | null {
  if (!hours) return null;
  if (hours.until && ymd > hours.until) return null;
  if (hours.closed?.some((r) => ymd >= r.from && ymd <= r.to)) return [];
  return hours.week[weekday].map(([o, c]) => {
    const open = clockMin(o, sun);
    const close = clockMin(c, sun);
    return [open, close <= open ? close + 1440 : close];
  });
}
