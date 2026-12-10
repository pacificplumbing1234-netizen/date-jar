import { CloudRain, Sun } from "lucide-react";
import { formatClock } from "@/lib/picker/time";
import { RAIN_LIKELY_PCT, type WindowWx } from "@/lib/picker/weather";

/** One line across the top: "Sat · 58°F · 10% rain · sunset 4:52pm". */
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
  const Icon = rainy ? CloudRain : Sun;
  return (
    <div className="weather" data-rain={rainy} role="status" aria-live="polite">
      <Icon aria-hidden="true" />
      <span>{label}</span>
      {wx ? (
        <>
          <span>{wx.tempF}°F</span>
          <span>{wx.rainPct}% rain</span>
        </>
      ) : (
        <span>{state === "loading" ? "checking the weather" : state === "error" ? "weather unavailable" : "no forecast yet"}</span>
      )}
      <span>
        sunset {sunIsLive ? "" : "about "}
        {formatClock(sunsetMin)}
      </span>
    </div>
  );
}
