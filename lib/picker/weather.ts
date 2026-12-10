// Live weather and sunset from Open-Meteo (free, no key, CC BY 4.0), fetched in
// the browser for the start point rounded to about 1 km.
import { roundForWeather, type Point } from "./geo";
import { fallbackSun, parseClock } from "./time";

export interface HourWx {
  /** minutes after midnight, Pacific */
  minute: number;
  tempF: number;
  /** null when the forecast has no rain chance that far out */
  rainPct: number | null;
  windMph: number;
}

export interface DayWx {
  ymd: string;
  sunriseMin: number | null;
  sunsetMin: number | null;
  hours: HourWx[];
}

export interface Forecast {
  fetchedAt: number;
  key: string;
  days: Record<string, DayWx>;
}

export interface WindowWx {
  /** typical temperature across the window */
  tempF: number;
  lowF: number;
  /** highest rain chance in the window */
  rainPct: number;
  windMph: number;
}

const FORECAST_DAYS = 16;
const MAX_AGE_MS = 30 * 60_000;
const cache = new Map<string, Forecast>();

export function forecastUrl(start: Point): string {
  const p = roundForWeather(start);
  const q = new URLSearchParams({
    latitude: p.lat.toFixed(2),
    longitude: p.lng.toFixed(2),
    hourly: "temperature_2m,precipitation_probability,wind_speed_10m",
    daily: "sunrise,sunset",
    temperature_unit: "fahrenheit",
    wind_speed_unit: "mph",
    timezone: "America/Los_Angeles",
    forecast_days: String(FORECAST_DAYS),
  });
  return `https://api.open-meteo.com/v1/forecast?${q.toString()}`;
}

interface OpenMeteoResponse {
  hourly?: {
    time?: string[];
    temperature_2m?: (number | null)[];
    precipitation_probability?: (number | null)[];
    wind_speed_10m?: (number | null)[];
  };
  daily?: { time?: string[]; sunrise?: (string | null)[]; sunset?: (string | null)[] };
}

/** "2026-12-10T16:52" to 1012 */
function localMinutes(stamp: string | null | undefined): number | null {
  if (!stamp) return null;
  return parseClock(stamp.slice(11, 16));
}

export function parseForecast(json: OpenMeteoResponse, key: string, now: number): Forecast {
  const days: Record<string, DayWx> = {};
  const dTimes = json.daily?.time ?? [];
  dTimes.forEach((ymd, i) => {
    days[ymd] = {
      ymd,
      sunriseMin: localMinutes(json.daily?.sunrise?.[i]),
      sunsetMin: localMinutes(json.daily?.sunset?.[i]),
      hours: [],
    };
  });
  const hTimes = json.hourly?.time ?? [];
  hTimes.forEach((stamp, i) => {
    const ymd = stamp.slice(0, 10);
    const minute = localMinutes(stamp);
    const tempF = json.hourly?.temperature_2m?.[i];
    if (minute === null || typeof tempF !== "number") return;
    const day = (days[ymd] ??= { ymd, sunriseMin: null, sunsetMin: null, hours: [] });
    day.hours.push({
      minute,
      tempF,
      rainPct: json.hourly?.precipitation_probability?.[i] ?? null,
      windMph: json.hourly?.wind_speed_10m?.[i] ?? 0,
    });
  });
  return { fetchedAt: now, key, days };
}

export async function fetchForecast(start: Point, signal?: AbortSignal): Promise<Forecast> {
  const p = roundForWeather(start);
  const key = `${p.lat.toFixed(2)},${p.lng.toFixed(2)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.fetchedAt < MAX_AGE_MS) return hit;
  const res = await fetch(forecastUrl(start), { signal });
  if (!res.ok) throw new Error(`weather: HTTP ${res.status}`);
  const forecast = parseForecast((await res.json()) as OpenMeteoResponse, key, Date.now());
  cache.set(key, forecast);
  return forecast;
}

/** Sun times for a day: live when we have them, a monthly rule of thumb otherwise. */
export function sunFor(ymd: string, forecast: Forecast | null): { sunriseMin: number; sunsetMin: number; live: boolean } {
  const day = forecast?.days[ymd];
  if (day && day.sunriseMin !== null && day.sunsetMin !== null) {
    return { sunriseMin: day.sunriseMin, sunsetMin: day.sunsetMin, live: true };
  }
  return { ...fallbackSun(ymd), live: false };
}

/** Weather across a stretch of one day, or null when there is no forecast for it. */
export function windowWeather(
  forecast: Forecast | null,
  ymd: string,
  startMin: number,
  endMin: number,
): WindowWx | null {
  const day = forecast?.days[ymd];
  if (!day) return null;
  // Hourly values cover the hour that follows, so include the hour the window starts in.
  const hours = day.hours.filter((h) => h.minute + 60 > startMin && h.minute < endMin);
  if (hours.length === 0) return null;
  const temps = hours.map((h) => h.tempF).sort((a, b) => a - b);
  return {
    tempF: Math.round(temps[Math.floor(temps.length / 2)]),
    lowF: Math.round(temps[0]),
    rainPct: Math.round(Math.max(0, ...hours.map((h) => h.rainPct ?? 0))),
    windMph: Math.round(Math.max(...hours.map((h) => h.windMph))),
  };
}

export const RAIN_LIKELY_PCT = 50;
export const COLD_EVENING_F = 50;
export const WINDY_MPH = 20;
