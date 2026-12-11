// Live weather and sunset from Open-Meteo (free, no key, CC BY 4.0), fetched in
// the browser for the start point rounded to about 1 km.
//
// Which forecast: the US National Blend of Models, the one the National Weather
// Service's own forecast is built on. Checked for Oakland on 2026-12-11, it was
// within a degree of the Weather Service hour by hour, while the service's
// default pick ran 3 to 5 degrees cool in the afternoon. The blend stops about
// 11 days out, so the last few days of the 16 fall back to the longer GFS run.
import { roundForWeather, type Point } from "./geo";
import { fallbackSun, parseClock } from "./time";

export interface HourWx {
  /** minutes after midnight, Pacific */
  minute: number;
  tempF: number;
  /** null when the forecast has no rain chance that far out */
  rainPct: number | null;
  windMph: number;
  /** how much of the sky is covered, 0 to 100; null when the forecast does not say */
  cloudPct: number | null;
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
  /** the warmest it gets in the window: what a day's forecast is known by */
  highF: number;
  /** typical cloud cover across the window, 0 to 100; null when unknown */
  cloudPct: number | null;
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
    hourly: "temperature_2m,precipitation_probability,wind_speed_10m,cloud_cover",
    daily: "sunrise,sunset",
    temperature_unit: "fahrenheit",
    wind_speed_unit: "mph",
    timezone: "America/Los_Angeles",
    forecast_days: String(FORECAST_DAYS),
    models: MODELS.join(","),
  });
  return `https://api.open-meteo.com/v1/forecast?${q.toString()}`;
}

/** In order of trust. Asked for together, each answer comes back with the model's name on the end. */
const MODELS = ["ncep_nbm_conus", "gfs_seamless"] as const;

type Series<T> = (T | null)[] | undefined;
interface OpenMeteoResponse {
  hourly?: { time?: string[] } & Record<string, Series<number> | string[]>;
  daily?: { time?: string[] } & Record<string, Series<string> | string[]>;
}

/** One value for one hour: the first model that has it, or the plain name when only one model was asked for. */
function pick<T>(block: Record<string, unknown> | undefined, name: string, i: number): T | null {
  for (const key of [...MODELS.map((m) => `${name}_${m}`), name]) {
    const v = (block?.[key] as (T | null)[] | undefined)?.[i];
    if (v !== null && v !== undefined) return v;
  }
  return null;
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
      sunriseMin: localMinutes(pick<string>(json.daily, "sunrise", i)),
      sunsetMin: localMinutes(pick<string>(json.daily, "sunset", i)),
      hours: [],
    };
  });
  const hTimes = json.hourly?.time ?? [];
  hTimes.forEach((stamp, i) => {
    const ymd = stamp.slice(0, 10);
    const minute = localMinutes(stamp);
    const tempF = pick<number>(json.hourly, "temperature_2m", i);
    if (minute === null || typeof tempF !== "number") return;
    const day = (days[ymd] ??= { ymd, sunriseMin: null, sunsetMin: null, hours: [] });
    day.hours.push({
      minute,
      tempF,
      rainPct: pick<number>(json.hourly, "precipitation_probability", i),
      windMph: pick<number>(json.hourly, "wind_speed_10m", i) ?? 0,
      cloudPct: pick<number>(json.hourly, "cloud_cover", i),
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
  const clouds = hours.map((h) => h.cloudPct).filter((c): c is number => c !== null).sort((a, b) => a - b);
  return {
    tempF: Math.round(temps[Math.floor(temps.length / 2)]),
    lowF: Math.round(temps[0]),
    highF: Math.round(temps[temps.length - 1]),
    cloudPct: clouds.length > 0 ? Math.round(clouds[Math.floor(clouds.length / 2)]) : null,
    rainPct: Math.round(Math.max(0, ...hours.map((h) => h.rainPct ?? 0))),
    windMph: Math.round(Math.max(...hours.map((h) => h.windMph))),
  };
}

export const RAIN_LIKELY_PCT = 50;
export const COLD_EVENING_F = 50;
export const WINDY_MPH = 20;
