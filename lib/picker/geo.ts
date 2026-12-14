// Distance and drive-time estimates (PLAN.md section 8). Straight-line distance
// and a rule of thumb: every number shown from here is labeled "about".
import type { Region } from "../schema";

export interface Point {
  lat: number;
  lng: number;
}

/**
 * The East Bay's stand-in start point: Frank H. Ogawa Plaza in downtown Oakland, a
 * public square. Never the real home (section 10). The app takes each area's own
 * from its area.json (`start`); this copy is what tests and local runs use.
 */
export const PLACEHOLDER_START: Point = { lat: 37.8053, lng: -122.2725 };

export function kmBetween(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Which side of San Francisco Bay a point is on. Rough boxes, good enough for tolls.
 * This is the one piece of local geography the code knows (an area asks for it with
 * "rules": "bay"). The boxes are rough: the Marin one runs north without end, so
 * Petaluma or Whiskeytown come out "marin". That is why a crossing only counts in an
 * area with the bay rule (`bay` on its pace, see below): no toll, no bridge, no parking
 * charge is ever added in another town.
 */
export function regionOf(p: Point): Region {
  // San Francisco proper (Treasure Island included).
  if (p.lat >= 37.7 && p.lat < 37.84 && p.lng <= -122.355) return "sf";
  // Marin: north of the Golden Gate and west of the Richmond shoreline.
  if (p.lat >= 37.82 && p.lng <= -122.44) return "marin";
  // Peninsula: south of the city, west of a line down the middle of the bay.
  if (p.lat < 37.7 && p.lng < -122.3 + (37.7 - p.lat) * 0.75) return "peninsula";
  return "eastbay";
}

export interface Drive {
  km: number;
  /** about this many minutes by car */
  minutes: number;
  crossesBay: boolean;
  from: Region;
  to: Region;
}

const BRIDGE_MINUTES = 15;

/** How fast a straight-line km goes by car: minutes = km x minutesPerKm + plusMinutes. */
export interface DrivePace {
  minutesPerKm: number;
  plusMinutes: number;
  /** The area has the bay rule: a drive across the water adds the bridge. Off everywhere else. */
  bay?: boolean;
}
/** City streets, as in Oakland and Berkeley, around the bay. An area with freeways between its towns states its own (`drive` in area.json). */
export const CITY_PACE: DrivePace = { minutesPerKm: 1.6, plusMinutes: 5, bay: true };

/** The pace an area drives at: its own, or city streets, with the bridge only where it has the bay rule. */
export const paceFor = (area: { drive?: { minutesPerKm: number; plusMinutes: number } | null; rules?: string | null }): DrivePace => ({
  ...(area.drive ?? CITY_PACE),
  bay: area.rules === "bay",
});

export function estimateDrive(from: Point, to: Point, pace: DrivePace = CITY_PACE): Drive {
  const km = kmBetween(from, to);
  const a = regionOf(from);
  const b = regionOf(to);
  // Over the water between the east side and the west (the Bay Bridge, the San Mateo, the Richmond):
  // a toll, and the bridge's own minutes. The Golden Gate, between the city or the Peninsula and
  // Marin: a toll too, but the straight line already covers its drive.
  const overWater = (a === "eastbay") !== (b === "eastbay");
  const goldenGate = !overWater && a !== "eastbay" && (a === "marin") !== (b === "marin");
  const crossesBay = Boolean(pace.bay) && (overWater || goldenGate);
  const minutes = Math.round(km * pace.minutesPerKm + pace.plusMinutes + (pace.bay && overWater ? BRIDGE_MINUTES : 0));
  return { km, minutes, crossesBay, from: a, to: b };
}

export const DISTANCE_BANDS = ["close", "easy", "adventure"] as const;
export type DistanceBand = (typeof DISTANCE_BANDS)[number];

/** Upper limit in drive minutes for each band. */
export const BAND_MINUTES: Record<DistanceBand, number> = { close: 15, easy: 30, adventure: 60 };

/** Estimates are rough, so a place two minutes over the line still counts. */
export function withinBand(minutes: number, band: DistanceBand): boolean {
  return minutes <= BAND_MINUTES[band] + 2;
}

export function widerBand(band: DistanceBand): DistanceBand | null {
  const i = DISTANCE_BANDS.indexOf(band);
  return i < DISTANCE_BANDS.length - 1 ? DISTANCE_BANDS[i + 1] : null;
}

/** Open-Meteo gets the start point rounded to 2 decimals, about 1 km (section 10). */
export function roundForWeather(p: Point): Point {
  return { lat: Math.round(p.lat * 100) / 100, lng: Math.round(p.lng * 100) / 100 };
}
