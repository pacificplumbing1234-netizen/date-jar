// What this phone remembers, in its own localStorage: settings, the home point,
// planned and past dates, and the never list. Every access is wrapped because
// private browsing can throw. On its own, nothing here is sent anywhere. Linked
// to a second phone (lib/jar/), the dates and the never list are shared and this
// is their copy on the phone; settings and the home point still never leave it.
import { DISTANCE_BANDS, type DistanceBand } from "./picker/geo";
import { CUISINE_FAMILIES } from "./schema";
import { isYmd } from "./picker/time";
import type { Ritual, SavedIdea } from "./jar/doc";
import type { DateEntry, Rating, Settings } from "./picker/types";

const KEYS = {
  settings: "datejar:settings",
  dates: "datejar:dates",
  nevers: "datejar:nevers",
  saved: "datejar:saved",
  ritual: "datejar:ritual",
} as const;

function read(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or blocked: it simply does not persist
  }
}

/** Bay Bridge toll: $8.50 through 2026, $9 with FasTrak from Jan 1, 2027. */
export function defaultToll(today: string): number {
  return today >= "2027-01-01" ? 9 : 8.5;
}

export function defaultSettings(today: string): Settings {
  return {
    home: null,
    names: ["", ""],
    budget: 60,
    distance: "easy",
    toll: defaultToll(today),
    parking: 20,
    includeSf: true,
    usualWhen: "tonight",
    usualTime: "auto",
    foodLove: [],
    foodSkip: [],
    pairings: true,
  };
}

const WHENS = ["tonight", "tomorrow", "weekend"] as const;
const TIMES = ["auto", "morning", "afternoon", "evening"] as const;

/** Known cuisine families only, no repeats. */
function families(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter((x): x is string => typeof x === "string" && (CUISINE_FAMILIES as readonly string[]).includes(x)))];
}

function num(v: unknown, fallback: number, min: number, max: number): number {
  return typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : fallback;
}

export function loadSettings(today: string): Settings {
  const d = defaultSettings(today);
  const s = read(KEYS.settings) as Partial<Settings> | null;
  if (!s || typeof s !== "object") return d;
  const home =
    s.home && typeof s.home.lat === "number" && typeof s.home.lng === "number"
      ? { lat: s.home.lat, lng: s.home.lng }
      : null;
  const names: [string, string] =
    Array.isArray(s.names) && s.names.length === 2
      ? [String(s.names[0] ?? "").slice(0, 20), String(s.names[1] ?? "").slice(0, 20)]
      : d.names;
  return {
    home,
    names,
    budget: num(s.budget, d.budget, 0, 2000),
    distance: DISTANCE_BANDS.includes(s.distance as DistanceBand) ? (s.distance as DistanceBand) : d.distance,
    // Settings no longer asks for these two (2026-12-12), so they are always the app's own: a figure saved
    // back when it could be typed would otherwise stay put when the toll changes.
    toll: d.toll,
    parking: d.parking,
    includeSf: typeof s.includeSf === "boolean" ? s.includeSf : d.includeSf,
    usualWhen: (WHENS as readonly unknown[]).includes(s.usualWhen) ? (s.usualWhen as Settings["usualWhen"]) : d.usualWhen,
    usualTime: (TIMES as readonly unknown[]).includes(s.usualTime) ? (s.usualTime as Settings["usualTime"]) : d.usualTime,
    // A family cannot be both loved and skipped: skip wins.
    foodLove: families(s.foodLove).filter((f) => !families(s.foodSkip).includes(f)),
    foodSkip: families(s.foodSkip),
    pairings: true, // the switch is gone: a second stop is always on offer
  };
}

export function saveSettings(settings: Settings): void {
  write(KEYS.settings, settings);
}

export function loadDates(): DateEntry[] {
  const raw = read(KEYS.dates);
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (e): e is DateEntry =>
      Boolean(e) && typeof e.id === "string" && isYmd(e.date) && typeof e.refId === "string" && typeof e.kindId === "string",
  );
}

export function saveDates(dates: DateEntry[]): void {
  write(KEYS.dates, dates);
}

export function loadNevers(): string[] {
  const raw = read(KEYS.nevers);
  return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
}

export function saveNevers(nevers: string[]): void {
  write(KEYS.nevers, nevers);
}

export function loadSaved(): SavedIdea[] {
  const raw = read(KEYS.saved);
  return Array.isArray(raw) ? raw.filter((x): x is SavedIdea => Boolean(x) && typeof x.refId === "string" && typeof x.title === "string" && typeof x.kindId === "string") : [];
}

export function saveSaved(saved: SavedIdea[]): void {
  write(KEYS.saved, saved);
}

export function loadRitual(): Ritual | null {
  const r = read(KEYS.ritual) as Ritual | null;
  return r && Number.isInteger(r.day) && r.day >= 0 && r.day <= 6 && Number.isInteger(r.minute) && r.minute >= 0 && r.minute < 1440 ? { day: r.day, minute: r.minute } : null;
}

export function saveRitual(ritual: Ritual | null): void {
  write(KEYS.ritual, ritual);
}

/** How far out What's on looks on this phone ("30", "60" or "any"). Anything else reads as not chosen. */
export function loadReach(): string | null {
  const r = read("datejar:reach");
  return typeof r === "string" ? r : null;
}

export function saveReach(reach: string): void {
  write("datejar:reach", reach);
}

/** Dark, light or "auto" on this phone, as it was saved (lib/look.ts reads what it means). */
export const LOOK_KEY = "datejar:look";

export function loadLook(): unknown {
  return read(LOOK_KEY);
}

export function saveLook(look: string): void {
  write(LOOK_KEY, look);
}

/** True the first time it is asked about a thing on this phone, false ever after. For a hint that should be said once. */
export function firstTime(what: string): boolean {
  const key = `datejar:once:${what}`;
  if (read(key)) return false;
  write(key, true);
  return true;
}

export const RATING_LABELS: Record<Rating, string> = {
  again: "Again!",
  good: "Good",
  nope: "Not for us",
};
