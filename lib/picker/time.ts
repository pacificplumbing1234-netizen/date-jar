// Everything in the picker happens in Pacific time, whatever the phone says.
// Days are "YYYY-MM-DD" strings and clock times are minutes after midnight.
import type { Season } from "../schema";

export const TZ = "America/Los_Angeles";

export interface PacificMoment {
  ymd: string;
  /** minutes after midnight, Pacific */
  minutes: number;
  /** 0 = Sunday */
  weekday: number;
}

const partsFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function pacific(d: Date): PacificMoment {
  const p: Record<string, string> = {};
  for (const part of partsFmt.formatToParts(d)) p[part.type] = part.value;
  const ymd = `${p.year}-${p.month}-${p.day}`;
  return { ymd, minutes: Number(p.hour) * 60 + Number(p.minute), weekday: weekdayOf(ymd) };
}

function utc(ymd: string): number {
  const [y, m, d] = ymd.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

export function addDays(ymd: string, n: number): string {
  return new Date(utc(ymd) + n * 86_400_000).toISOString().slice(0, 10);
}

export function weekdayOf(ymd: string): number {
  return new Date(utc(ymd)).getUTCDay();
}

export function monthOf(ymd: string): number {
  return Number(ymd.slice(5, 7));
}

/** Whole days from a to b (positive when b is later). */
export function daysBetween(a: string, b: string): number {
  return Math.round((utc(b) - utc(a)) / 86_400_000);
}

export function isYmd(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(utc(s));
}

/** "19:30" to 1170. */
export function parseClock(hhmm: string | null | undefined): number | null {
  if (!hhmm) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** 1012 to "4:52pm". */
export function formatClock(minutes: number): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h24 = Math.floor(m / 60);
  const mm = m % 60;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}${mm === 0 ? "" : `:${String(mm).padStart(2, "0")}`}${h24 < 12 ? "am" : "pm"}`;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function weekdayName(ymd: string, short = false): string {
  const name = WEEKDAYS[weekdayOf(ymd)];
  return short ? name.slice(0, 3) : name;
}

/** "Dec 12" */
export function monthDay(ymd: string): string {
  return `${MONTHS[monthOf(ymd) - 1]} ${Number(ymd.slice(8, 10))}`;
}

/** "Today", "Tomorrow", "Saturday", or "Sat, Dec 19" once it is a week or more away. */
export function dayLabel(ymd: string, today: string): string {
  const diff = daysBetween(today, ymd);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff > 1 && diff < 7) return weekdayName(ymd);
  return `${weekdayName(ymd, true)}, ${monthDay(ymd)}`;
}

export function seasonOf(ymd: string): Season {
  const m = monthOf(ymd);
  if (m === 12 || m <= 2) return "winter";
  if (m <= 5) return "spring";
  if (m <= 8) return "summer";
  return "fall";
}

/** The real instant for a Pacific wall-clock time (handles daylight saving). */
export function pacificToDate(ymd: string, minutes: number): Date {
  const base = utc(ymd) + minutes * 60_000;
  for (const offsetHours of [8, 7]) {
    const guess = new Date(base + offsetHours * 3_600_000);
    const p = pacific(guess);
    if (p.ymd === ymd && p.minutes === ((minutes % 1440) + 1440) % 1440) return guess;
  }
  return new Date(base + 8 * 3_600_000);
}

/** An ISO timestamp (with offset) to its Pacific day and clock time. */
export function isoToPacific(iso: string): PacificMoment | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return pacific(d);
}

// Rough Bay Area sun times by month (minutes after midnight, wall clock), used
// only when the live forecast is unavailable or the date is past its range.
const SUNSET_BY_MONTH = [1035, 1070, 1155, 1185, 1210, 1230, 1225, 1195, 1150, 1105, 1020, 1012];
const SUNRISE_BY_MONTH = [445, 420, 440, 395, 360, 348, 358, 382, 408, 434, 405, 435];

export function fallbackSun(ymd: string): { sunriseMin: number; sunsetMin: number } {
  const i = monthOf(ymd) - 1;
  return { sunriseMin: SUNRISE_BY_MONTH[i], sunsetMin: SUNSET_BY_MONTH[i] };
}

/**
 * Days when places often keep other hours than their usual week (Christmas Eve, New Year's Eve and
 * the big holidays). A place's own page may list them, and the first independent check found the
 * catalog missing most of those that did, so on these days a card says its hours are not confirmed.
 */
export function holidayOn(ymd: string): string | null {
  const md = ymd.slice(5);
  const fixed: Record<string, string> = { "01-01": "New Year's Day", "07-04": "the Fourth of July", "12-24": "Christmas Eve", "12-25": "Christmas Day", "12-31": "New Year's Eve" };
  if (fixed[md]) return fixed[md];
  // Thanksgiving: the fourth Thursday of November.
  if (md.startsWith("11-") && weekdayOf(ymd) === 4) {
    const day = Number(ymd.slice(8, 10));
    if (day >= 22 && day <= 28) return "Thanksgiving";
  }
  return null;
}
