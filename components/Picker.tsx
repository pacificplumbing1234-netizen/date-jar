"use client";

import { CalendarHeart, ChevronLeft, Info, Lock, Settings as SettingsIcon, SlidersHorizontal, Sparkles, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { listReasons } from "@/lib/format";
import { APP_NAME } from "@/lib/site";
import type { Catalog } from "@/lib/schema";
import { currentPosition } from "@/lib/geocode-home";
import { windowsFor } from "@/lib/picker/candidates";
import { BAND_MINUTES, PLACEHOLDER_START, roundForWeather, type Point } from "@/lib/picker/geo";
import { downloadIcs, mapsUrl } from "@/lib/picker/links";
import { budgetLimit, defaultFilters, drawSurprise, runPicker, topThree } from "@/lib/picker/pick";
import { dayLabel, monthDay, pacific, weekdayName } from "@/lib/picker/time";
import type { DateEntry, Env, Filters, PickResult, Rating, Scored, Settings } from "@/lib/picker/types";
import { fetchForecast, sunFor, windowWeather, type Forecast } from "@/lib/picker/weather";
import { loadDates, loadNevers, loadSettings, RATING_LABELS, saveDates, saveNevers, saveSettings } from "@/lib/storage";
import { ActionBar } from "./ActionBar";
import { DatesSheet } from "./DatesSheet";
import { JarMark } from "./JarMark";
import { DetailSheet } from "./DetailSheet";
import { FilterSheet } from "./FilterSheet";
import { BigCard, MiniCard } from "./ResultCard";
import { SettingsSheet } from "./SettingsSheet";
import { WeatherStrip } from "./WeatherStrip";

type Mode = "surprise" | "three";

interface Result {
  mode: Mode;
  pick: PickResult;
  today: string;
  /** surprise: the idea on screen */
  current: Scored | null;
  /** everything shown in this run so far, so a reroll or three more never repeats */
  shown: Scored[];
  /** one turn each: a reroll in surprise, three more in show me 3 */
  rerolled: [boolean, boolean];
  /** show me 3 */
  three: Scored[];
}

const SWAP_MS = 150;
const RATINGS: Rating[] = ["again", "good", "nope"];

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}


export function Picker({ catalog }: { catalog: Catalog }) {
  // This component only ever mounts in the browser (see App.tsx), so reading
  // the phone's saved state during the first render is safe.
  const [now, setNow] = useState(() => new Date());
  const today = pacific(now).ymd;
  const [settings, setSettingsState] = useState<Settings>(() => loadSettings(pacific(new Date()).ymd));
  const [dates, setDatesState] = useState<DateEntry[]>(() => loadDates());
  const [nevers, setNeversState] = useState<string[]>(() => loadNevers());
  const [filters, setFilters] = useState<Filters>(() => defaultFilters(loadSettings(pacific(new Date()).ymd)));
  const [here, setHere] = useState<Point | null>(null);
  const [weather, setWeather] = useState<{ key: string; forecast: Forecast | null; failed: boolean } | null>(null);

  const [result, setResult] = useState<Result | null>(null);
  const [viewLeaving, setViewLeaving] = useState(false);
  const [cardLeaving, setCardLeaving] = useState(false);
  const [sheet, setSheet] = useState<"filters" | "dates" | "settings" | null>(null);
  const [detail, setDetail] = useState<Scored | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setSettings = useCallback((next: Settings) => {
    setSettingsState(next);
    saveSettings(next);
  }, []);
  const setDates = useCallback((next: DateEntry[]) => {
    setDatesState(next);
    saveDates(next);
  }, []);
  const setNevers = useCallback((next: string[]) => {
    setNeversState(next);
    saveNevers(next);
  }, []);

  // Keep "now" fresh when the app comes back from the background.
  useEffect(() => {
    const tick = () => setNow(new Date());
    const onVisible = () => document.visibilityState === "visible" && tick();
    const id = setInterval(tick, 5 * 60_000);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const start: Point = filters.startFrom === "here" && here ? here : (settings.home ?? PLACEHOLDER_START);
  const wxPoint = roundForWeather(start);
  const wxKey = `${wxPoint.lat},${wxPoint.lng}`;

  // Live forecast for the start point (rounded to about 1 km before it leaves the phone).
  useEffect(() => {
    const controller = new AbortController();
    const [lat, lng] = wxKey.split(",").map(Number);
    fetchForecast({ lat, lng }, controller.signal)
      .then((forecast) => setWeather({ key: wxKey, forecast, failed: false }))
      .catch((err: unknown) => {
        if ((err as Error)?.name !== "AbortError") setWeather({ key: wxKey, forecast: null, failed: true });
      });
    return () => controller.abort();
  }, [wxKey]);

  const forecast = weather?.key === wxKey ? weather.forecast : null;
  const wxState = weather?.key !== wxKey ? "loading" : weather.failed ? "error" : "ready";

  const makeEnv = useCallback(
    (at: Date, from: Point): Env => ({ now: at, start: from, forecast, history: dates, nevers, settings, rng: Math.random }),
    [forecast, dates, nevers, settings],
  );

  // What the weather strip describes: the first day and stretch the filters point at.
  const strip = useMemo(() => {
    const env = makeEnv(now, start);
    const w = windowsFor(filters, env)[0] ?? { ymd: today, startMin: pacific(now).minutes, endMin: 23 * 60, allDay: false };
    const sun = sunFor(w.ymd, forecast);
    const evening = w.ymd === today && w.startMin >= 15 * 60;
    return {
      label: w.ymd === today ? (evening ? "Tonight" : "Today") : dayLabel(w.ymd, today),
      wx: windowWeather(forecast, w.ymd, w.startMin, w.endMin),
      sun,
    };
  }, [filters, forecast, makeEnv, now, start, today]);

  // ---- running the picker ----------------------------------------------------

  /** Fade the current view out, swap, and let the new one play its entrance. */
  const swapView = useCallback((apply: () => void) => {
    if (prefersReducedMotion()) return apply();
    setViewLeaving(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      apply();
      setViewLeaving(false);
    }, SWAP_MS);
  }, []);

  const resolveStart = useCallback(async (): Promise<Point> => {
    if (filters.startFrom === "here") {
      const p = here ?? (await currentPosition());
      if (p) {
        if (!here) setHere(p);
        return p;
      }
      toast("Could not get your location", { description: "Starting from home instead." });
    }
    return settings.home ?? PLACEHOLDER_START;
  }, [filters.startFrom, here, settings.home]);

  const run = useCallback(
    async (mode: Mode, overrides?: { nevers?: string[]; dates?: DateEntry[] }) => {
      const at = new Date();
      const from = await resolveStart();
      const env = { ...makeEnv(at, from), ...(overrides?.nevers ? { nevers: overrides.nevers } : {}), ...(overrides?.dates ? { history: overrides.dates } : {}) };
      const pick = runPicker(catalog, filters, env);
      const first = mode === "surprise" ? drawSurprise(pick.candidates, Math.random) : null;
      const three = mode === "three" ? topThree(pick.candidates, Math.random) : [];
      const next: Result = {
        mode,
        pick,
        today: pacific(at).ymd,
        current: first,
        shown: first ? [first] : three,
        rerolled: [false, false],
        three,
      };
      setNow(at);
      setSheet(null);
      setDetailOpen(false);
      swapView(() => setResult(next));
    },
    [catalog, filters, makeEnv, resolveStart, swapView],
  );

  /** One turn each, in both modes: a new idea in Surprise us, three new ones in Show me 3. */
  const reroll = useCallback(
    (who: 0 | 1) => {
      if (!result || result.rerolled[who] || cardLeaving) return;
      const seen = new Set(result.shown.map((c) => c.refId));
      const rerolled: [boolean, boolean] = [...result.rerolled];
      rerolled[who] = true;
      let next: Partial<Result>;
      if (result.mode === "three") {
        const three = topThree(
          result.pick.candidates.filter((c) => !seen.has(c.refId)),
          Math.random,
        );
        if (three.length === 0) {
          toast("Those are the only ideas that fit right now");
          return;
        }
        next = { three, shown: [...result.shown, ...three] };
      } else {
        const current = drawSurprise(result.pick.candidates, Math.random, {
          refIds: seen,
          kindIds: new Set(result.shown.map((c) => c.kind.id)),
        });
        if (!current) {
          toast("That is the only idea that fits right now");
          return;
        }
        next = { current, shown: [...result.shown, current] };
      }
      const apply = () => {
        setResult({ ...result, ...next, rerolled });
        setCardLeaving(false);
      };
      if (prefersReducedMotion()) return apply();
      setCardLeaving(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(apply, 140);
    },
    [cardLeaving, result],
  );

  const goHome = useCallback(() => {
    setDetailOpen(false);
    swapView(() => setResult(null));
  }, [swapView]);

  const lockIn = useCallback(
    (c: Scored) => {
      const entry: DateEntry = {
        id: `${c.refId}:${c.date}:${Date.now().toString(36)}`,
        date: c.date,
        createdAt: new Date().toISOString(),
        refType: c.type,
        refId: c.refId,
        kindId: c.kind.id,
        group: c.kind.group,
        title: c.title,
        where: c.place?.label ?? null,
        startMin: c.flags.timeUnknown ? null : c.startMin,
        timeNote: c.timeNote,
        url: c.url,
        mapsUrl: c.mapsQuery ? mapsUrl(c.mapsQuery) : null,
        status: "planned",
      };
      // One plan per idea per day: locking the same thing twice replaces it.
      setDates([...dates.filter((d) => !(d.refId === c.refId && d.date === c.date)), entry]);
      const day = dayLabel(c.date, pacific(new Date()).ymd);
      toast(`Locked in for ${day === "Today" || day === "Tomorrow" ? day.toLowerCase() : day}`, {
        action: { label: "Add to calendar", onClick: () => downloadIcs(c) },
        duration: 6000,
      });
      goHome();
    },
    [dates, goHome, setDates],
  );

  const never = useCallback(
    (c: Scored) => {
      const key = c.type === "template" ? `kind:${c.kind.id}` : c.refId;
      const next = nevers.includes(key) ? nevers : [...nevers, key];
      setNevers(next);
      setDetailOpen(false);
      toast("Got it. That will not come up again.", {
        action: { label: "Undo", onClick: () => setNevers(next.filter((k) => k !== key)) },
      });
      if (result) void run(result.mode, { nevers: next });
    },
    [nevers, result, run, setNevers],
  );

  const rate = useCallback(
    (id: string, rating: Rating | undefined) => setDates(dates.map((d) => (d.id === id ? { ...d, status: "done", rating } : d))),
    [dates, setDates],
  );
  // The newest list, so an Undo that lands after other changes keeps them.
  const latestDates = useRef(dates);
  useEffect(() => {
    latestDates.current = dates;
  }, [dates]);

  /** Cancel a plan or remove a past date, with Undo (every caller gets it). */
  const removeDate = useCallback(
    (id: string) => {
      const gone = dates.find((d) => d.id === id);
      if (!gone) return;
      setDates(dates.filter((d) => d.id !== id));
      toast(gone.date >= today ? "Plan cancelled" : "Removed", {
        description: gone.title,
        action: { label: "Undo", onClick: () => setDates([...latestDates.current.filter((d) => d.id !== gone.id), gone]) },
        duration: 5000,
      });
    },
    [dates, setDates, today],
  );

  const openDetail = (c: Scored) => {
    setDetail(c);
    setDetailOpen(true);
  };

  // Show me 3: a reason all three share is said once, above the list.
  const threeReasons = listReasons(result?.three ?? []);

  // ---- derived bits for the home screen -------------------------------------

  const nextUp = dates.filter((d) => d.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
  const toRate = dates.filter((d) => d.date < today && !d.rating).sort((a, b) => b.date.localeCompare(a.date))[0];
  const names: [string, string] = [settings.names[0].trim() || "You", settings.names[1].trim() || "Partner"];

  const whenWords =
    filters.when === "tonight"
      ? "tonight"
      : filters.when === "tomorrow"
        ? "tomorrow"
        : filters.when === "weekend"
          ? "this weekend"
          : filters.date
            ? `on ${weekdayName(filters.date, true)}, ${monthDay(filters.date)}`
            : "that day";
  const limit = budgetLimit(filters, settings);
  const summary = [
    filters.when === "date" && filters.date ? `${weekdayName(filters.date, true)}, ${monthDay(filters.date)}` : whenWords.replace(/^t/, "T"),
    `within about ${BAND_MINUTES[filters.distance]} min`,
    limit === Infinity ? "any budget" : limit === 0 ? "free" : `about $${limit} for two`,
    filters.setting !== "either" ? filters.setting : null,
    filters.vibe !== "any" ? filters.vibe : null,
  ]
    // Each part stays whole (no-break spaces), so a wrap only falls after a dot.
    .flatMap((part) => (part ? [part.replace(/ /g, "\u00a0")] : []))
    .join("\u00a0· ");

  // ---- render -----------------------------------------------------------------

  return (
    <main className="shell">
      <header className="topbar">
        {result ? (
          <button type="button" className="back-btn" onClick={goHome}>
            <ChevronLeft aria-hidden="true" />
            Back
          </button>
        ) : (
          <span className="wordmark">
            <JarMark />
            {APP_NAME}
          </span>
        )}
        <div className="topbar-actions">
          <button type="button" className="icon-btn" aria-label="Our dates" onClick={() => setSheet("dates")}>
            <CalendarHeart aria-hidden="true" />
            {toRate && <span className="dot" aria-hidden="true" />}
          </button>
          <button type="button" className="icon-btn" aria-label="Settings" onClick={() => setSheet("settings")}>
            <SettingsIcon aria-hidden="true" />
          </button>
        </div>
      </header>

      <WeatherStrip label={strip.label} wx={strip.wx} sunsetMin={strip.sun.sunsetMin} sunIsLive={strip.sun.live} state={wxState} />

      {!result ? (
        <div className="view" data-leaving={viewLeaving}>
          <section className="hero">
            <h1>What are we doing {whenWords}?</h1>
            <p>One real, local idea that fits the weather, the drive and the budget.</p>
            <button type="button" className="summary-btn" onClick={() => setSheet("filters")} aria-label={`Filters: ${summary}. Change them.`}>
              <SlidersHorizontal aria-hidden="true" />
              <span>{summary}</span>
            </button>
          </section>

          {toRate && (
            <section className="rate-card" aria-label="Rate your last date">
              <p>
                How was <strong>{toRate.title}</strong>?
              </p>
              <div className="rate-row">
                {RATINGS.map((r) => (
                  <button key={r} type="button" className="chip" onClick={() => rate(toRate.id, r)}>
                    {RATING_LABELS[r]}
                  </button>
                ))}
              </div>
            </section>
          )}

          <div className="actions">
            <button type="button" className="btn btn-primary" onClick={() => void run("surprise")}>
              <Sparkles aria-hidden="true" />
              Surprise us
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setSheet("filters")}>
              <SlidersHorizontal aria-hidden="true" />
              Plan a date
            </button>
            {nextUp ? (
              <button type="button" className="quiet-line" onClick={() => setSheet("dates")}>
                <Lock aria-hidden="true" />
                <span>
                  Next up: <strong>{nextUp.title}</strong>, {dayLabel(nextUp.date, today).toLowerCase()}
                </span>
              </button>
            ) : !settings.home ? (
              <button type="button" className="quiet-line" onClick={() => setSheet("settings")}>
                Set your home for better distances
              </button>
            ) : (
              <div className="quiet-line" aria-hidden="true" />
            )}
          </div>
        </div>
      ) : (
        <div
          className="view result"
          data-leaving={viewLeaving}
          data-bar={(result.mode === "surprise" && result.current !== null) || (result.mode === "three" && result.three.length > 0)}
        >
          {(result.pick.notes.length > 0 || result.pick.warnings.length > 0) && (
            <div className="notes">
              {result.pick.warnings.map((text) => (
                <p className="note" data-tone="warn" key={text}>
                  <TriangleAlert aria-hidden="true" />
                  <span>{text}</span>
                </p>
              ))}
              {result.pick.notes.map((text) => (
                <p className="note" key={text}>
                  <Info aria-hidden="true" />
                  <span>{text}</span>
                </p>
              ))}
            </div>
          )}

          {result.mode === "surprise" && result.current && (
            <>
              <BigCard
                key={result.current.id}
                c={result.current}
                today={result.today}
                leaving={cardLeaving}
                onMore={() => openDetail(result.current!)}
              />
              <ActionBar
                label="Rerolls, one each"
                pill={(i) => (result.rerolled[i] ? `${names[i]} rerolled` : `${names[i]}: reroll`)}
                used={result.rerolled}
                onUse={reroll}
                spentLine="That’s both rerolls. This is the one."
              >
                <button type="button" className="btn btn-primary" onClick={() => lockIn(result.current!)}>
                  <Lock aria-hidden="true" />
                  Lock it in
                </button>
              </ActionBar>
            </>
          )}

          {result.mode === "three" && result.three.length > 0 && (
            <>
              <h2 className="result-head">{result.three.length === 3 ? "Three that fit" : "What fits"}</h2>
              {threeReasons.shared && <p className="result-sub">{threeReasons.shared}</p>}
              <div className="three-list" data-leaving={cardLeaving}>
                {result.three.map((c, i) => (
                  <MiniCard key={c.id} c={c} today={result.today} index={i} reason={threeReasons.each[i]} onOpen={() => openDetail(c)} />
                ))}
              </div>
              <ActionBar
                label="Three more, once each"
                pill={(i) => (result.rerolled[i] ? `${names[i]} rerolled` : `${names[i]}: 3 more`)}
                used={result.rerolled}
                onUse={reroll}
                spentLine="That’s both rerolls. Pick one of these."
              >
                <button type="button" className="btn btn-quiet" onClick={() => setSheet("filters")}>
                  <SlidersHorizontal aria-hidden="true" />
                  Filters
                </button>
              </ActionBar>
            </>
          )}

          {((result.mode === "surprise" && !result.current) || (result.mode === "three" && result.three.length === 0)) && (
            <div className="empty">
              <h2>Nothing fits that</h2>
              <p>Even after loosening distance, time and budget. Try a different day, or fewer filters.</p>
              <div className="mt-3">
                <button type="button" className="btn btn-primary btn-small" onClick={() => setSheet("filters")}>
                  Change filters
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <FilterSheet
        open={sheet === "filters"}
        onOpenChange={(open) => setSheet(open ? "filters" : null)}
        filters={filters}
        onChange={setFilters}
        onReset={() => setFilters(defaultFilters(settings))}
        settings={settings}
        today={today}
        onSurprise={() => void run("surprise")}
        onThree={() => void run("three")}
      />
      <DatesSheet
        open={sheet === "dates"}
        onOpenChange={(open) => setSheet(open ? "dates" : null)}
        dates={dates}
        today={today}
        onRate={rate}
        onRemove={removeDate}
        onSurprise={() => void run("surprise")}
      />
      <SettingsSheet
        open={sheet === "settings"}
        onOpenChange={(open) => setSheet(open ? "settings" : null)}
        settings={settings}
        onChange={(next) => {
          // The usual distance is also the filter's starting point.
          if (next.distance !== settings.distance) setFilters({ ...filters, distance: next.distance });
          setSettings(next);
        }}
      />
      <DetailSheet
        c={detail}
        today={result?.today ?? today}
        open={detailOpen}
        onOpenChange={setDetailOpen}
        onLock={lockIn}
        onNever={never}
      />
    </main>
  );
}
