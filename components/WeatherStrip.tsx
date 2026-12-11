import { CloudOff, CloudRain, Sun } from "lucide-react";
import { formatClock } from "@/lib/picker/time";
import { RAIN_LIKELY_PCT, type WindowWx } from "@/lib/picker/weather";

/**
 * One line across the top: "Sat · 58°F · 10% rain · sunset 4:52pm". It must
 * fit on one line down to 320px wide, so while the forecast loads it says only
 * that, and the sunset joins once there is something to show beside it.
 */
export function WeatherStrip({
  label,
  wx,
  sunsetMin,
  sunIsLive,
  state,
}: {
  label: string;
  wx: WindowWx | null;
  sunsetMin: number;
  sunIsLive: boolean;
  state: "loading" | "ready" | "error";
}) {
  const rainy = wx !== null && wx.rainPct >= RAIN_LIKELY_PCT;
  const Icon = wx === null && state !== "loading" ? CloudOff : rainy ? CloudRain : Sun;
  return (
    <div className="weather" data-rain={rainy} role="status" aria-live="polite">
      <Icon aria-hidden="true" />
      <span>{label}</span>
      {wx ? (
        <>
          <span>{wx.tempF}°F</span>
          <span>{wx.rainPct}% rain</span>
        </>
      ) : state === "loading" ? (
        <span>checking the weather</span>
      ) : (
        <span className="wx-missing">{state === "error" ? "no forecast" : "no forecast yet"}</span>
      )}
      {state !== "loading" && (
        <span>
          sunset {sunIsLive ? "" : "about "}
          {formatClock(sunsetMin)}
        </span>
      )}
    </div>
  );
}
