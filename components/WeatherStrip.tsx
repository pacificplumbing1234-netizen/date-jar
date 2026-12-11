import { Cloud, CloudMoon, CloudOff, CloudRain, CloudSun, Moon, Sun } from "lucide-react";
import { formatClock } from "@/lib/picker/time";
import { RAIN_LIKELY_PCT, type WindowWx } from "@/lib/picker/weather";

/** Mostly covered, and partly: where the icon changes. */
const CLOUDY_PCT = 70;
const PARTLY_PCT = 35;

/**
 * One line across the top: "Sat · 58°F · 10% Rain · Sunset 4:52pm". It must
 * fit on one line down to 320px wide, so while the forecast loads it says only
 * that, and the sunset joins once there is something to show beside it.
 *
 * The number is the one a person expects for that stretch: for a day, its high
 * (what every forecast leads with); for an evening, what it is like out that
 * evening. The icon follows the sky: rain, cloud, or a sun by day and a moon
 * by night.
 */
export function WeatherStrip({
  label,
  wx,
  sunsetMin,
  sunIsLive,
  state,
  evening,
}: {
  label: string;
  wx: WindowWx | null;
  sunsetMin: number;
  sunIsLive: boolean;
  state: "loading" | "ready" | "error";
  /** the stretch is an evening ("Tonight"), not a day */
  evening: boolean;
}) {
  const rainy = wx !== null && wx.rainPct >= RAIN_LIKELY_PCT;
  const cloud = wx?.cloudPct ?? 0;
  const Sky = cloud >= CLOUDY_PCT ? Cloud : cloud >= PARTLY_PCT ? (evening ? CloudMoon : CloudSun) : evening ? Moon : Sun;
  const Icon = wx === null && state !== "loading" ? CloudOff : rainy ? CloudRain : Sky;
  return (
    <div className="weather" data-rain={rainy} role="status" aria-live="polite">
      <Icon aria-hidden="true" />
      <span>{label}</span>
      {wx ? (
        <>
          <span>{evening ? wx.tempF : wx.highF}°F</span>
          <span>{wx.rainPct}% Rain</span>
        </>
      ) : state === "loading" ? (
        <span>Checking the weather</span>
      ) : (
        <span className="wx-missing">{state === "error" ? "No forecast" : "No forecast yet"}</span>
      )}
      {state !== "loading" && (
        <span>
          Sunset {sunIsLive ? "" : "about "}
          {formatClock(sunsetMin)}
        </span>
      )}
    </div>
  );
}
