import type { Group, Kind, Region, Setting, TimeOfDay, Vibe } from "../schema";
import type { DistanceBand, Point } from "./geo";
import type { Forecast } from "./weather";

// ---- what the two of us choose ---------------------------------------------

export type When = "tonight" | "tomorrow" | "weekend" | "date";
export type TimeOfDayChoice = "auto" | "morning" | "afternoon" | "evening";
export type TimeAvailable = "any" | "2h" | "half" | "full";
export type SettingChoice = "either" | "inside" | "outside";
export type BudgetChoice = "usual" | "free" | "40" | "100" | "splurge";
export type StartFrom = "home" | "here";
export type StackChoice = "one" | "food" | "two";

export interface Filters {
  when: When;
  /** only when `when` is "date" */
  date?: string;
  timeOfDay: TimeOfDayChoice;
  timeAvailable: TimeAvailable;
  distance: DistanceBand;
  setting: SettingChoice;
  vibe: Vibe | "any";
  budget: BudgetChoice;
  startFrom: StartFrom;
  /** What kind of date: one thing, one thing with food added, or two things to do. Only Plan a date sets it. */
  stack: StackChoice;
}

// ---- what the phone remembers (localStorage on day 1, Supabase later) -------

export interface Settings {
  /** Home point, kept on this phone only. null until it is set. */
  home: Point | null;
  names: [string, string];
  /** usual budget for two, USD */
  budget: number;
  distance: DistanceBand;
  /** Bay Bridge toll, USD */
  toll: number;
  /** typical San Francisco parking, USD */
  parking: number;
  includeSf: boolean;
  /** the day a new search starts on */
  usualWhen: "tonight" | "tomorrow" | "weekend";
  /** the time of day a new search starts on, when it is not for tonight */
  usualTime: TimeOfDayChoice;
  /** cuisine families (lib/schema.ts) that get a small boost */
  foodLove: string[];
  /** cuisine families that are never offered, as an idea or as an add-on */
  foodSkip: string[];
  /** offer an add-on (dinner after, dessert, food for a picnic) when one fits */
  pairings: boolean;
}

export type Rating = "again" | "good" | "nope";

export interface DateEntry {
  id: string;
  /** day the date is for, YYYY-MM-DD */
  date: string;
  createdAt: string;
  refType: Candidate["type"];
  refId: string;
  kindId: string;
  group: Group;
  title: string;
  where: string | null;
  /** minutes after midnight, only when the listing gave a start time */
  startMin: number | null;
  /** a true timing note the app worked out, such as the sunset arrive-by; null when there is none */
  timeNote?: string | null;
  /** the add-on of a stacked date (a meal, a treat, food to take along), when one was added */
  then?: { title: string; label: string; order: "before" | "after"; where: string | null; url: string | null; /** the color it wears as a stop; absent on plans made before 2026-12-12 */ group?: Group };
  /** whether the card called it an evening idea ("Tonight"), so the plan on the home screen says the same */
  evening?: boolean;
  url: string | null;
  mapsUrl: string | null;
  status: "planned" | "done";
  rating?: Rating;
  /** one line to remember it by, written the morning after (optional, private to the two phones) */
  note?: string;
  /** photos from the date, oldest first. Only what points at each one: the pictures are kept on the phones (lib/photos). */
  photos?: PhotoRef[];
  /** how long to plan on, in minutes (both stops of a stacked date): the shared calendar ends the entry with it */
  minutes?: number;
  /** linked phones: the member who locked it in or asked for it */
  by?: string;
  /**
   * Linked phones set to "we both say yes": "waiting" until the other one
   * answers, "declined" after a no. Absent on a plan, which is the only thing
   * the picker, the home screen and the calendar count as a date.
   */
  ask?: "waiting" | "declined";
}

// ---- the picker's working set ----------------------------------------------

export interface DayWindow {
  ymd: string;
  startMin: number;
  endMin: number;
  /** true when the window is a whole day rather than one part of it */
  allDay: boolean;
  /** true for "tonight" and a picked evening: only evening and night ideas fit, plus sunset spots */
  evening?: boolean;
}

export interface CostBreakdown {
  /** null when the listing did not say: shown as "check the listing" */
  activity: [number, number] | null;
  /** what the estimate falls back to when activity is unknown */
  assumed: [number, number];
  food: [number, number] | null;
  toll: number;
  parking: number;
  total: [number, number];
}

export interface Candidate {
  /** unique per idea and day */
  id: string;
  type: "spot" | "event" | "recurring" | "annual" | "template";
  /** id of the spot, event, rule or (for templates) kind: history and "never" use it */
  refId: string;
  kind: Kind;
  title: string;
  /** null for home dates */
  place: {
    label: string;
    city: string | null;
    point: Point | null;
    approximate: boolean;
    /** street address and town, when it is known: shown in the details, never on the card */
    address?: string | null;
    /**
     * Approximate, but only to within a neighborhood (a feed event placed in "Downtown Berkeley",
     * not just "Oakland"): close enough to offer something nearby, as long as the distance is said with "about".
     */
    near?: boolean;
    region: Region | null;
  } | null;
  /** search text for the Maps link */
  mapsQuery: string | null;
  date: string;
  /** when it starts and ends, minutes after midnight; null when open-ended */
  startMin: number | null;
  endMin: number | null;
  /** a start worth putting in the calendar */
  suggestedStart: number;
  /** part of the day it is suggested for, when it has no clock time of its own */
  part: TimeOfDay | null;
  timeNote: string | null;
  minutes: number;
  setting: Setting;
  vibes: Vibe[];
  driveMin: number | null;
  crossesBay: boolean;
  cost: CostBreakdown;
  costNote: string | null;
  url: string | null;
  /** places only: the day its details were last checked against its official page (YYYY-MM-DD) */
  checked: string | null;
  /** places with known hours: the stretch it is open that the visit falls in, minutes after midnight */
  open: { from: number; to: number } | null;
  /** a caveat about the hours, from the official page ("Last seating an hour before closing.") */
  hoursNote: string | null;
  /** food places only: the broad family, for the food preferences in Settings */
  cuisineFamily: string | null;
  /** food places only: what kind of food, in the source's words ("Laotian") */
  cuisine: string | null;
  summary: string | null;
  tips: string | null;
  note: string | null;
  flags: {
    /** recurring or annual rule that no listing has confirmed for this date */
    unconfirmed: boolean;
    booking: boolean;
    bart: boolean;
    timeUnknown: boolean;
    /** a venue whose shows change from night to night, so the calendar decides whether tonight works */
    showsVary: boolean;
    /** a place you walk into, whose opening hours its official page did not make clear */
    hoursUnknown: boolean;
    /** the source marked the listing as sponsored (a paid placement) */
    sponsored: boolean;
  };
  /** inputs to the score */
  fresh: { justAdded: boolean; openedDaysAgo: number | null };
  timely: { lastChance: boolean; lastChanceLabel: string | null; inSeason: boolean };
}

export interface Scored extends Candidate {
  score: number;
  /** a true reason to go now; null when there is none (never the generic kind blurb) */
  reason: string | null;
}

/** One photo on a date. The picture is found by its id; the size is kept so a tile has its shape before it loads. */
export interface PhotoRef {
  id: string;
  w: number;
  h: number;
  /** when it was added, ISO */
  at: string;
  /** who added it, on linked phones */
  by?: string;
}

export interface Env {
  now: Date;
  start: Point;
  forecast: Forecast | null;
  history: DateEntry[];
  /** spot, event, rule ids or "kind:<id>" that either of us marked never */
  nevers: string[];
  /** ids of ideas the two of us saved for later: the jar leans toward them */
  saved?: string[];
  settings: Settings;
  rng: () => number;
  /** the area's own pace for drive estimates (lib/picker/geo.ts). Left out, a city's. */
  pace?: import("./geo").DrivePace;
  /** how far out a dated thing may be and still be listed in What's on, in minutes of driving. Left out, any distance. */
  reachMin?: number | null;
}

export interface PickResult {
  candidates: Scored[];
  /** what had to loosen to find enough ("Nothing within about 15 min, showing up to 30.") */
  notes: string[];
  warnings: string[];
  /** the filters after any loosening */
  filters: Filters;
  windows: DayWindow[];
}
