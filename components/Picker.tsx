"use client";

import { Check, ChevronDown, ChevronLeft, Heart, MapPin, Hourglass, ImagePlus, Info, Send, Settings as SettingsIcon, TriangleAlert } from "lucide-react";
import { type CSSProperties, type PointerEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { isEvening, listReasons, planStops, planTitle } from "@/lib/format";
import { isPlan, MAX_PHOTOS, type Ritual, type SavedIdea } from "@/lib/jar/doc";
import { ritualText, useJar, type JarState } from "@/lib/jar/useJar";
import { usePhotos } from "@/lib/photos/usePhotos";
import { adoptArea, APP_MARK, chooseArea, chosenArea, inBox, said } from "@/lib/area";
import { APP_NAME, APP_TAGLINE } from "@/lib/site";
import { CUISINE_FAMILIES, type Catalog, type CuisineFamily } from "@/lib/schema";
import { currentPosition } from "@/lib/geocode-home";
import { AGENDA_REACHES, agendaPool, USUAL_REACH, type AgendaPick, type AgendaReach } from "@/lib/picker/agenda";
import { windowsFor } from "@/lib/picker/candidates";
import { paceFor, roundForWeather, type Point } from "@/lib/picker/geo";
import { mapsRouteUrl, mapsUrl } from "@/lib/picker/links";
import { addSlots, type AddSlot, type Pairing } from "@/lib/picker/pair";
import { defaultFilters, drawSurprise, runPicker, topThree } from "@/lib/picker/pick";
import { planSlots } from "@/lib/picker/replan";
import { savedEnding, savedIsOver, savedViews } from "@/lib/picker/saved";
import { dayLabel, formatClock, isoToPacific, monthDay, pacific, weekdayName } from "@/lib/picker/time";
import type { DateEntry, Env, Filters, PickResult, Rating, Scored, Settings, StackChoice } from "@/lib/picker/types";
import { fetchForecast, sunFor, windowWeather, type Forecast } from "@/lib/picker/weather";
import { firstTime, loadDates, loadNevers, loadReach, loadRitual, loadSaved, loadSettings, saveReach, RATING_LABELS, saveDates, saveNevers, saveRitual, saveSaved, saveSettings } from "@/lib/storage";
import { ActionBar } from "./ActionBar";
import { StopSheet, type Adding } from "./SecondStop";
import { AgendaView, type AgendaSpan } from "./AgendaView";
import { DatesView } from "./DatesView";
import { JarDraw } from "./JarDraw";
import { JarMark } from "./JarMark";
import { LockedIn } from "./LockedIn";
import { DetailSheet } from "./DetailSheet";
import { groupVars } from "./KindChip";
import { FilterSheet } from "./FilterSheet";
import { NoteForm } from "./NoteForm";
import type { ViewerItem } from "./PhotoViewer";
import { AddPhotos } from "./Photos";
import { BigCard, MiniCard } from "./ResultCard";
import { CitySheet } from "./CitySheet";
import { SettingsSheet } from "./SettingsSheet";
import { ShareSheet } from "./ShareSheet";
import { Stops } from "./Stops";
import { TabBar, type Tab } from "./TabBar";
import { WeatherStrip } from "./WeatherStrip";
import { Working } from "./Working";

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
  /** how the idea on screen arrives: the full reveal for a first draw, a light swap for a reroll */
  enter: "draw" | "swap";
  /** what Plan a date asked for: with "food" or "two", an idea arrives with its add-on already on */
  stack: StackChoice;
  /** every idea that fit, before the list was narrowed to ones that can be stacked: where a second thing to do comes from */
  all: Scored[];
}

const SWAP_MS = 150;
/** A reroll's old card is gone sooner than a first draw's view swap: no build-up on a repeat. */
const REROLL_OUT_MS = 110;
/** The reveal is over by about a second after the tap. Until then, a touch finishes it at once. */
const REVEAL_MS = 1100;
const RATINGS: Rating[] = ["again", "good", "nope"];

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// ---- the plan on the home screen ---------------------------------------------

/** How long "Noted." stays on the rating card before it fades. */
const RATED_HOLD_MS = 1600;
/** How long the one-line note waits to be touched before the card bows out. Long enough to read and decide. */
const NOTE_WAIT_MS = 12_000;
/** And once the field has been left empty. */
const NOTE_LEFT_MS = 2500;
/** Again lifts the kind and Not for us sinks it (lib/picker/score.ts); Good changes nothing. */
const RATED_WORDS: Record<Rating, string> = {
  again: "Noted. More like that.",
  good: "Noted. Glad it was good.",
  nope: "Noted. Less like that.",
};

/** The plan's day in the app's own words: "Tonight", "Today", "Tomorrow", "Saturday", "Sat, Dec 19". */
function planDay(d: DateEntry, today: string, nowMin: number): string {
  if (d.date !== today) return dayLabel(d.date, today);
  // The word the card used when it was locked in, so the two never disagree.
  if (typeof d.evening === "boolean") return d.evening ? "Tonight" : "Today";
  // Plans saved before that was kept: go by a listed start, else by the clock.
  return (d.startMin ?? nowMin) >= 16 * 60 ? "Tonight" : "Today";
}

/** Only a time that is true: the listing's start, or the note the app worked out (sunset arrive-by). Never a leave-by. */
function planTime(d: DateEntry): string | null {
  if (typeof d.startMin === "number") return `Starts at ${formatClock(d.startMin)}`;
  return d.timeNote ?? null;
}

const step = (i: number) => ({ "--i": i }) as CSSProperties;


export function Picker({ catalog, linking }: { catalog: Catalog; linking: boolean }) {
  // This component only ever mounts in the browser (see App.tsx), so reading
  // the phone's saved state during the first render is safe.
  const [now, setNow] = useState(() => new Date());
  const today = pacific(now).ymd;
  const [settings, setSettingsState] = useState<Settings>(() => loadSettings(pacific(new Date()).ymd));
  const [dates, setDatesState] = useState<DateEntry[]>(() => loadDates());
  const [nevers, setNeversState] = useState<string[]>(() => loadNevers());
  // Saved for later, and jar night: shared with the other phone when linked, like dates and the never list.
  const [saved, setSavedState] = useState<SavedIdea[]>(() => loadSaved());
  const [ritual, setRitualState] = useState<Ritual | null>(() => loadRitual());
  const [filters, setFilters] = useState<Filters>(() => defaultFilters(loadSettings(pacific(new Date()).ymd)));
  const [here, setHere] = useState<Point | null>(null);
  // Set while an idea waits for the phone to say where it is, which can take a few seconds the first time.
  const [locating, setLocating] = useState<Mode | null>(null);
  const locatingNow = useRef(false);
  // Everything local comes from the area this page was built for (data/areas/<id>/area.json).
  const area = catalog.area;
  // A home saved while in another area is not this area's home: the area's public square stands in.
  const home = useMemo(() => (settings.home && inBox(area, settings.home) ? settings.home : null), [area, settings.home]);
  // An app on the home screen always opens at the address it was added from. When this phone has
  // since chosen another area in Settings, go there. A plain link to an area is left alone.
  useEffect(() => {
    // A phone opening the app for the first time keeps the area of the link it was sent.
    adoptArea(area.id);
    const chosen = chosenArea();
    if (!chosen || chosen === area.id) return;
    const launched = window.location.pathname === "/" || new URLSearchParams(window.location.search).has(APP_MARK);
    const to = catalog.areas.find((a) => a.id === chosen);
    if (launched && to) window.location.replace(`${to.href}?${APP_MARK}=1`);
  }, [area.id, catalog.areas]);
  const [weather, setWeather] = useState<{ key: string; forecast: Forecast | null; failed: boolean } | null>(null);

  const [result, setResult] = useState<Result | null>(null);
  const [viewLeaving, setViewLeaving] = useState(false);
  const [cardLeaving, setCardLeaving] = useState(false);
  // The three places: the jar, the list of what is on, and our dates. An idea on screen sits over whichever is open.
  const [tab, setTab] = useState<Tab>("jar");
  const [span, setSpan] = useState<AgendaSpan>("7");
  const [agendaPick, setAgendaPick] = useState<AgendaPick>("all");
  // How far out What's on looks. It opens at half an hour's drive and remembers a wider choice on this phone.
  const [reach, setReachState] = useState<AgendaReach>(() => {
    const kept = loadReach();
    return (AGENDA_REACHES as readonly string[]).includes(kept ?? "") ? (kept as AgendaReach) : USUAL_REACH;
  });
  const setReach = useCallback((next: AgendaReach) => {
    setReachState(next);
    saveReach(next);
  }, []);
  const shell = useRef<HTMLElement | null>(null);
  const [sheet, setSheet] = useState<"filters" | "settings" | "city" | "share" | null>(null);
  const [detail, setDetail] = useState<Scored | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Stacking, per idea on screen: which add-on is on offer, and whether it has been added.
  const [pairs, setPairs] = useState<Record<string, { slot: string; i: number; on: boolean }>>({});
  // The full list of second stops for the idea on the card.
  const [stopsOpen, setStopsOpen] = useState(false);
  // When the reveal on screen ends (performance.now() time). 0 when none is playing.
  const revealUntil = useRef(0);
  // "Lock it in": the card settles, then the home hero arrives as the plan.
  const [settling, setSettling] = useState(false);
  // Starts as "fade": the first frame holds its hero back (App.tsx), so this one eases in.
  const [heroEnter, setHeroEnter] = useState<"settle" | "fade" | null>("fade");
  const [announce, setAnnounce] = useState("");
  // The locked-in screen stands in for the home question. "Plan another date" brings the question back
  // for a while; and the date just locked in is the one shown, even when an earlier plan exists.
  const [another, setAnother] = useState(false);
  const [justLocked, setJustLocked] = useState<string | null>(null);
  const [planStopsOpen, setPlanStopsOpen] = useState(false);
  // The home rating card, after a tap: a short "Noted." in place, then it fades
  // and keeps its space until the home screen is next shown, so nothing jumps.
  // After Again or Good the card offers one line to remember the date by ("note"), and says "Kept." when one is written.
  const [rated, setRated] = useState<{ id: string; title: string; rating: Rating; gone: boolean; step: "ack" | "note" | "kept" } | null>(null);
  const rateTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setSettings = useCallback((next: Settings) => {
    setSettingsState(next);
    saveSettings(next);
  }, []);
  // What the two of us share (dates, the never list, the saved list, jar night) changes only through the jar
  // (lib/jar/useJar.ts): it applies a change here at once and, when this phone is linked, sends it on. Either
  // way the result lands here and is kept on the phone.
  const showState = useCallback((next: JarState) => {
    setDatesState(next.dates);
    saveDates(next.dates);
    setNeversState(next.nevers);
    saveNevers(next.nevers);
    setSavedState(next.saved);
    saveSaved(next.saved);
    setRitualState(next.ritual);
    saveRitual(next.ritual);
  }, []);
  const jarState = useMemo<JarState>(() => ({ dates, nevers, saved, ritual }), [dates, nevers, saved, ritual]);
  const jar = useJar({
    available: linking,
    state: jarState,
    name: settings.names[0],
    partnerFallback: settings.names[1].trim() || "your partner",
    today,
    onState: showState,
    onNews: (n) => toast(n.title, { description: n.description }),
  });
  const partnerName = jar.partner?.name ?? null;
  // Only a real plan counts as a date. Something still waiting for an answer is an idea.
  const plans = useMemo(() => dates.filter(isPlan), [dates]);
  const savedIds = useMemo(() => saved.map((x) => x.refId), [saved]);
  const savedSet = useMemo(() => new Set(savedIds), [savedIds]);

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

  const start: Point = filters.startFrom === "here" && here ? here : (home ?? area.start);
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
    (at: Date, from: Point): Env => ({ now: at, start: from, forecast, history: plans, nevers, saved: savedIds, settings, rng: Math.random, pace: paceFor(area) }),
    [area, forecast, plans, nevers, savedIds, settings],
  );

  // What the weather strip describes: the first day and stretch the filters point at.
  const strip = useMemo(() => {
    const env = makeEnv(now, start);
    const w = windowsFor(filters, env)[0] ?? { ymd: today, startMin: pacific(now).minutes, endMin: 23 * 60, allDay: false };
    const sun = sunFor(w.ymd, forecast);
    const evening = w.ymd === today && w.startMin >= 15 * 60;
    return {
      // An evening on any day (tonight, or a Saturday evening picked in Plan a date): the strip then speaks of the evening.
      evening: evening || Boolean(w.evening),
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
    return home ?? area.start;
  }, [area.start, filters.startFrom, here, home]);

  const run = useCallback(
    async (mode: Mode, overrides?: { nevers?: string[]; dates?: DateEntry[]; enter?: Result["enter"] }) => {
      if (locatingNow.current) return;
      if (filters.startFrom === "here" && !here) {
        locatingNow.current = true;
        setLocating(mode);
      }
      const from = await resolveStart();
      locatingNow.current = false;
      setLocating(null);
      const at = new Date();
      const env = { ...makeEnv(at, from), ...(overrides?.nevers ? { nevers: overrides.nevers } : {}), ...(overrides?.dates ? { history: overrides.dates } : {}) };
      const found = runPicker(catalog, filters, env);
      // Plan a date asked for food or for two things: draw only from ideas that have one to add.
      // (If nothing near anything fits, the ideas stand alone and a line says so.)
      let pick = found;
      if (filters.stack !== "one") {
        const stackable = found.candidates.filter((c) =>
          addSlots(c, catalog, env, filters, found.candidates).some((slot) => slot.food === (filters.stack === "food")),
        );
        if (stackable.length > 0) pick = { ...found, candidates: stackable };
        else toast(filters.stack === "food" ? "Nothing close enough to eat near these" : "No second stop fits these", { description: "So here they are on their own." });
      }
      const first = mode === "surprise" ? drawSurprise(pick.candidates, Math.random) : null;
      const three = mode === "three" ? topThree(pick.candidates, Math.random) : [];
      const next: Result = {
        mode,
        stack: filters.stack,
        all: found.candidates,
        pick,
        today: pacific(at).ymd,
        current: first,
        shown: first ? [first] : three,
        rerolled: [false, false],
        three,
        enter: overrides?.enter ?? "draw",
      };
      // The reveal plays once the view has swapped; a touch before it ends finishes it.
      revealUntil.current = first && next.enter === "draw" ? performance.now() + SWAP_MS + REVEAL_MS : 0;
      setNow(at);
      setSheet(null);
      setDetailOpen(false);
      swapView(() => {
        setPairs({});
        setTab("jar");
        window.scrollTo(0, 0);
        setResult(next);
      });
    },
    [catalog, filters, here, makeEnv, resolveStart, swapView],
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
        next = { three, shown: [...result.shown, ...three], enter: "swap" };
      } else {
        const current = drawSurprise(result.pick.candidates, Math.random, {
          refIds: seen,
          kindIds: new Set(result.shown.map((c) => c.kind.id)),
        });
        if (!current) {
          toast("That is the only idea that fits right now");
          return;
        }
        next = { current, shown: [...result.shown, current], enter: "swap" };
      }
      const apply = () => {
        setResult({ ...result, ...next, rerolled });
        setCardLeaving(false);
      };
      if (prefersReducedMotion()) return apply();
      setCardLeaving(true);
      if (timer.current) clearTimeout(timer.current);
      // A reroll is a repeat: a quicker swap, with none of the build-up a first draw gets.
      revealUntil.current = 0;
      timer.current = setTimeout(apply, result.mode === "surprise" ? REROLL_OUT_MS : 140);
    },
    [cardLeaving, result],
  );

  const goHome = useCallback(() => {
    setDetailOpen(false);
    // Coming back is not a new plan: the home screen just fades in, no settle.
    setHeroEnter(null);
    setRated(null);
    swapView(() => setResult(null));
  }, [swapView]);

  /** Switch tabs. Tapping the tab you are on goes back to its top. */
  const goTab = useCallback(
    (next: Tab) => {
      if (next === tab) return window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
      setDetailOpen(false);
      setAnother(false);
      setJustLocked(null);
      setHeroEnter(null);
      setRated(null);
      swapView(() => {
        setTab(next);
        window.scrollTo(0, 0);
      });
    },
    [swapView, tab],
  );

  // A list that scrolls under the status bar needs a backing there, but only once it has moved.
  useEffect(() => {
    const mark = () => {
      const el = shell.current;
      const scrolled = String(window.scrollY > 4);
      if (el && el.dataset.scrolled !== scrolled) el.dataset.scrolled = scrolled;
    };
    mark();
    window.addEventListener("scroll", mark, { passive: true });
    return () => window.removeEventListener("scroll", mark);
  }, []);

  const lockIn = useCallback(
    (c: Scored, add: Pairing | null = null) => {
      const route =
        add && c.mapsQuery
          ? add.order === "after"
            ? mapsRouteUrl(c.mapsQuery, add.mapsQuery)
            : mapsRouteUrl(add.mapsQuery, c.mapsQuery)
          : null;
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
        evening: isEvening(c),
        url: c.url,
        mapsUrl: route ?? (c.mapsQuery ? mapsUrl(c.mapsQuery) : add ? mapsUrl(add.mapsQuery) : null),
        ...(add ? { then: { title: add.name, label: add.label, order: add.order, where: add.where, url: add.url, group: add.group } } : {}),
        minutes: c.minutes + (add?.addsMinutes ?? 0),
        status: "planned",
      };
      // One plan per idea per day: locking the same thing twice replaces it (lib/jar/doc.ts).
      // Linked and set to "we both say yes", this sends it to the other phone instead.
      const asking = jar.asks ? (partnerName ?? "your partner") : null;
      jar.mutate({ t: "date.put", entry });
      if (asking) toast(`Sent to ${asking}`, { description: "It becomes a date when they say yes." });
      // No toast: the card settles and the home screen becomes the plan. Unlike
      // other view swaps this one fades even under reduced motion (opacity only
      // there), so the ending never just cuts.
      setDetailOpen(false);
      setRated(null);
      setAnother(false);
      setJustLocked(entry.id);
      setHeroEnter("settle");
      setSettling(true);
      setViewLeaving(true);
      const at = pacific(new Date());
      setAnnounce(`${asking ? `Sent to ${asking}` : "Locked in"}. ${planDay(entry, at.ymd, at.minutes)}: ${planTitle(entry)}.`);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        setResult(null);
        // Locked in from the list: the plan is on the jar's home, so that is where it lands.
        setTab("jar");
        window.scrollTo(0, 0);
        setViewLeaving(false);
        setSettling(false);
        setCardLeaving(false); // in case a reroll was mid-swap
      }, SWAP_MS);
    },
    [jar, partnerName],
  );

  const never = useCallback(
    (c: Scored) => {
      const key = c.type === "template" ? `kind:${c.kind.id}` : c.refId;
      const next = nevers.includes(key) ? nevers : [...nevers, key];
      jar.mutate({ t: "never.add", key });
      setDetailOpen(false);
      toast("Got it. That will not come up again.", {
        action: { label: "Undo", onClick: () => jar.mutate({ t: "never.remove", key }) },
      });
      if (result) void run(result.mode, { nevers: next, enter: "swap" });
    },
    [jar, nevers, result, run],
  );

  const rate = useCallback((id: string, rating: Rating | undefined) => jar.mutate({ t: "date.rate", dateId: id, rating: rating ?? null }), [jar]);

  /** The heart: not tonight, but one day. On the list the jar leans toward it; a second tap takes it off. */
  const toggleSave = useCallback(
    (c: Scored) => {
      if (savedSet.has(c.refId)) return jar.mutate({ t: "save.remove", refId: c.refId });
      // A dated event carries its last listed day, so it can leave the list by itself once that has passed.
      const ev = c.type === "event" ? catalog.events.find((e) => e.id === c.refId) : undefined;
      const until = ev
        ?.occurrences.map((o) => isoToPacific(o.start)?.ymd ?? o.start.slice(0, 10))
        .sort()
        .at(-1);
      jar.mutate({ t: "save.add", idea: { refId: c.refId, refType: c.type, kindId: c.kind.id, title: c.title, at: new Date().toISOString(), ...(until ? { until } : {}) } });
      // Said once, the first time: where it went and what it changes.
      if (firstTime("saved")) toast("Saved for later", { description: "It is in Our dates, and the jar will lean toward it." });
    },
    [catalog, jar, savedSet],
  );

  // Photos on a date: kept on this phone at once, and sent to the other one behind the scenes.
  const photos = usePhotos({ dates, jar });
  const addPhotos = useCallback(
    async (d: DateEntry, files: File[]) => {
      const r = await photos.add(d, files);
      if (r.over > 0) toast(`A date keeps ${MAX_PHOTOS} photos`, { description: r.added > 0 ? `Added the first ${r.added}.` : "Remove one to add another." });
      if (r.unread > 0) toast(r.unread === 1 ? "One file could not be read as a photo" : `${r.unread} files could not be read as photos`);
      return r;
    },
    [photos],
  );
  const removePhoto = useCallback(
    (it: ViewerItem) => {
      photos.remove(it.date.id, it.photo.id);
      toast("Photo removed", { action: { label: "Undo", onClick: () => photos.putBack(it.date.id, it.photo) }, duration: 5000 });
    },
    [photos],
  );

  /** Off the saved list from Our dates, with Undo. */
  const unsave = useCallback(
    (refId: string) => {
      const idea = saved.find((x) => x.refId === refId);
      if (!idea) return;
      jar.mutate({ t: "save.remove", refId });
      toast("Off the saved list", { description: idea.title, action: { label: "Undo", onClick: () => jar.mutate({ t: "save.add", idea }) }, duration: 5000 });
    },
    [jar, saved],
  );

  // A saved event whose last day has passed is worth nothing: it leaves the list (on both phones).
  const { mutate } = jar;
  useEffect(() => {
    for (const idea of saved) if (savedIsOver(idea, today)) mutate({ t: "save.remove", refId: idea.refId });
  }, [mutate, saved, today]);

  /** Cancel a plan or remove a past date, with Undo (every caller gets it). */
  const removeDate = useCallback(
    (id: string) => {
      const gone = dates.find((d) => d.id === id);
      if (!gone) return;
      jar.mutate({ t: "date.remove", dateId: id });
      // Undo puts it back exactly as it was, on both phones.
      toast(gone.ask ? (gone.ask === "waiting" ? "Taken back" : "Removed") : gone.date >= today ? "Plan cancelled" : "Removed", {
        description: gone.title,
        action: { label: "Undo", onClick: () => jar.mutate({ t: "date.restore", dateId: gone.id }) },
        duration: 5000,
      });
    },
    [dates, jar, today],
  );

  /** Tap to skip: any touch during the reveal finishes it at once, and still does what it touched. */
  const skipReveal = (e: PointerEvent<HTMLDivElement>) => {
    if (performance.now() > revealUntil.current) return;
    revealUntil.current = 0;
    for (const a of e.currentTarget.getAnimations({ subtree: true })) a.finish();
  };

  const openDetail = (c: Scored) => {
    setDetail(c);
    setDetailOpen(true);
  };

  // Saved for later with the next day each can be done: for Our dates, and for one line on the home screen.
  const savedList = useMemo(
    () => (result || tab === "on" || saved.length === 0 ? [] : savedViews(catalog, makeEnv(now, start), saved)),
    [catalog, makeEnv, now, result, saved, start, tab],
  );
  const ending = savedEnding(savedList, today);

  // What's on: built only while its tab is open.
  const pool = useMemo(() => (tab === "on" ? agendaPool(catalog, makeEnv(now, start)) : []), [catalog, makeEnv, now, start, tab]);

  // Stacking: what can be added to each idea on screen (the one drawn, or the three) and to the one open in
  // the sheet. Food comes from the catalog's places; a second thing to do comes from the other ideas that fit.
  const wantStack = result?.stack ?? "one";
  const stack = useMemo(() => {
    const ideas = [...(result?.current ? [result.current] : []), ...(result?.three ?? []), ...(detail ? [detail] : [])];
    const env = makeEnv(now, start);
    const others = result?.all ?? pool;
    const byId: Record<string, AddSlot[]> = {};
    // Asking for a stacked date in Plan a date counts even when the everyday offer is switched off in Settings.
    // A second stop is always on offer (the switch that turned the offer off is gone: stacking is meant to be seen).
    for (const c of ideas) byId[c.id] ??= addSlots(c, catalog, env, filters, others);
    return byId;
  }, [catalog, detail, filters, makeEnv, now, pool, result, start]);
  /** What can be added to an idea, which option is on show, whether it has been added, and the ways to change that. */
  const stackOf = (c: Scored | null): Adding => {
    const slots = c ? (stack[c.id] ?? []) : [];
    // A date planned "with food" or as "two things" arrives with that add-on on. Otherwise it is only offered.
    const asked = wantStack === "one" ? null : (slots.find((x) => x.food === (wantStack === "food")) ?? null);
    const at = (c && pairs[c.id]) || { slot: (asked ?? slots[0])?.key ?? "", i: 0, on: asked !== null };
    const slot = slots.find((x) => x.key === at.slot) ?? slots[0] ?? null;
    const list = slot?.options ?? [];
    const index = list.length > 0 ? at.i % list.length : 0;
    const offer = list[index] ?? null;
    const put = (next: { slot: string; i: number; on: boolean }) => c && setPairs((all) => ({ ...all, [c.id]: next }));
    const key = slot?.key ?? "";
    // Every option, to pick another from. "Another" stays with the same kind of stop when it can
    // (another dinner, not suddenly a bookstore), and never lands on the one already chosen.
    const every = slots.flatMap((x) => x.options.map((_, i) => ({ slot: x.key, i })));
    const others = every.filter((o) => !(at.on && o.slot === key && o.i === index));
    const alike = others.filter((o) => o.slot === key);
    const from = at.on && alike.length > 0 ? alike : others;
    return {
      slots,
      total: every.length,
      added: at.on ? offer : null,
      onChoose: (slotKey, i) => put({ slot: slotKey, i, on: true }),
      onShuffle:
        from.length > 0
          ? () => {
              const next = from[Math.floor(Math.random() * from.length)];
              put({ slot: next.slot, i: next.i, on: true });
            }
          : undefined,
      onRemove: () => put({ slot: key, i: at.i, on: false }),
    };
  };
  // The locked-in screen and Our dates: what could go with each plan still ahead.
  const planAdds = useMemo(() => {
    const out: Record<string, { main: Scored; slots: AddSlot[] }> = {};
    if (tab === "on" || result) return out;
    const env = makeEnv(now, start);
    const base = defaultFilters(settings);
    for (const d of dates) {
      const got = planSlots(d, catalog, env, base);
      if (got) out[d.id] = got;
    }
    return out;
  }, [catalog, dates, makeEnv, now, result, settings, start, tab]);
  /** A plan's second stop in Our dates: the options, the one it has, and the ways to change it. Null when nothing can be offered. */
  const stopsFor = (d: DateEntry): Adding | null => {
    const got = planAdds[d.id];
    if (!got) return null;
    const { main } = got;
    const every = got.slots.flatMap((s) => s.options);
    const then = d.then;
    const added = then ? (every.find((p) => p.name === then.title && p.order === then.order) ?? null) : null;
    const route = (p: Pairing) => (main.mapsQuery ? (p.order === "after" ? mapsRouteUrl(main.mapsQuery, p.mapsQuery) : mapsRouteUrl(p.mapsQuery, main.mapsQuery)) : mapsUrl(p.mapsQuery));
    const put = (p: Pairing | null) =>
      jar.mutate({
        t: "date.then",
        dateId: d.id,
        then: p ? { title: p.name, label: p.label, order: p.order, where: p.where, url: p.url, group: p.group } : null,
        mapsUrl: p ? route(p) : main.mapsQuery ? mapsUrl(main.mapsQuery) : null,
        minutes: main.minutes + (p?.addsMinutes ?? 0),
      });
    // "Another" stays with the same kind of stop when it can, and never lands on the one already chosen.
    const others = every.filter((p) => p !== added);
    const alike = added ? others.filter((p) => p.role === added.role && p.order === added.order) : [];
    const from = alike.length > 0 ? alike : others;
    return {
      slots: got.slots,
      total: every.length,
      added,
      onChoose: (slotKey, i) => {
        const p = got.slots.find((s) => s.key === slotKey)?.options[i];
        if (p) put(p);
      },
      onShuffle: from.length > 0 ? () => put(from[Math.floor(Math.random() * from.length)]) : undefined,
      onRemove: () => put(null),
    };
  };
  const drawn = stackOf(result?.mode === "surprise" ? result.current : null);
  const opened = stackOf(detail);
  // Settings lists only the kinds of food the catalog actually has.
  const foodFamilies = useMemo(
    () => CUISINE_FAMILIES.filter((f) => catalog.spots.some((sp) => sp.status === "active" && sp.cuisineFamily === f)) as CuisineFamily[],
    [catalog],
  );

  // Show me 3: a reason all three share is said once, above the list.
  const threeReasons = listReasons(result?.three ?? []);

  /** Rating from the home card: saved at once, acknowledged in place, then the card fades. */
  const fadeRated = (ms: number) => {
    if (rateTimer.current) clearTimeout(rateTimer.current);
    rateTimer.current = setTimeout(() => setRated((r) => (r ? { ...r, gone: true } : r)), ms);
  };
  const rateHere = (d: DateEntry, rating: Rating) => {
    if (rated) return;
    rate(d.id, rating);
    // A good night gets one optional line to remember it by. One that was not for us is simply noted.
    const step = rating === "nope" ? "ack" : "note";
    setRated({ id: d.id, title: d.title, rating, gone: false, step });
    fadeRated(step === "note" ? NOTE_WAIT_MS : RATED_HOLD_MS);
  };
  /** The line is kept on the date (and on the other phone). Never required: leaving the field alone is an answer too. */
  const keepNote = (note: string) => {
    if (!rated) return;
    jar.mutate({ t: "date.note", dateId: rated.id, note });
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setRated({ ...rated, step: "kept" });
    fadeRated(RATED_HOLD_MS);
  };

  /** The plan's own Cancel. removeDate shows the Undo toast. */
  const cancelPlan = (id: string) => {
    setHeroEnter("fade");
    removeDate(id);
  };

  useEffect(
    () => () => {
      if (rateTimer.current) clearTimeout(rateTimer.current);
    },
    [],
  );

  // ---- derived bits for the home screen -------------------------------------

  const byDay = (a: DateEntry, b: DateEntry) => a.date.localeCompare(b.date);
  const nextUp = plans.filter((d) => d.date >= today).sort(byDay)[0];
  const toRate = plans.filter((d) => d.date < today && !d.rating).sort((a, b) => b.date.localeCompare(a.date))[0];
  // Linked phones set to "we both say yes": what the other one sent here, and what this phone sent there.
  const mine = (d: DateEntry) => !d.by || d.by === jar.me;
  const askedOfMe = dates.filter((d) => d.ask === "waiting" && !mine(d) && d.date >= today).sort(byDay);
  const myAsks = dates.filter((d) => d.ask && mine(d) && d.date >= today).sort(byDay);
  const who = partnerName ?? "your partner";
  const Who = who.charAt(0).toUpperCase() + who.slice(1);
  // The date just locked in is the one its own moment is about, even with an earlier plan on the books.
  const fresh = justLocked ? plans.find((d) => d.id === justLocked && d.date >= today) : undefined;
  // What leads the home screen: a question waiting for this phone's answer, then the next plan, then what this phone is waiting on.
  const lead: { kind: "asked" | "plan" | "waiting" | "declined"; d: DateEntry } | null = askedOfMe[0]
    ? { kind: "asked", d: askedOfMe[0] }
    : (fresh ?? nextUp)
      ? { kind: "plan", d: fresh ?? nextUp }
      : myAsks[0]
        ? { kind: myAsks[0].ask === "declined" ? "declined" : "waiting", d: myAsks[0] }
        : null;

  /** Yes makes it a date on both phones. No tells the one who asked. Neither can be taken back, by design: the answer is the answer. */
  const answer = (d: DateEntry, yes: boolean) => {
    setHeroEnter(yes ? "settle" : "fade");
    jar.mutate({ t: "date.answer", dateId: d.id, yes });
    const at = pacific(new Date());
    if (yes) setAnnounce(`Locked in. ${planDay(d, at.ymd, at.minutes)}: ${planTitle(d)}.`);
    else toast("Passed on that one", { description: `${Who} will see it.` });
  };

  // Whose turn it is to pick: the one who did not lock in the last date. Said softly and never enforced
  // (either of you can still pick), and only on linked phones, where the app knows who did what.
  const lastBy = jar.partner ? ([...plans].filter((d) => d.by).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]?.by ?? null) : null;
  const turn = lastBy === null ? null : lastBy === jar.me ? "theirs" : lastBy === jar.partner?.id ? "mine" : null;
  const turnText = turn === "mine" ? "Your turn to pick" : turn === "theirs" ? `${Who}’s turn to pick` : null;
  // Jar night: the evening the two of you set for picking. The app says so on the day, and never counts the weeks.
  const jarNight = ritual !== null && pacific(now).weekday === ritual.day;
  const askLabel = jarNight ? (turnText ? `Jar night · ${turnText.charAt(0).toLowerCase()}${turnText.slice(1)}` : "Jar night") : turnText;

  /** A text to the other one, through the phone's own share sheet. */
  const send = async (text: string) => {
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        toast("Copied. Paste it in a message.");
      }
    } catch {
      // the share sheet was closed
    }
  };
  const nudge = (d: DateEntry) => send(`I found a date for us, ${dayLabel(d.date, today).toLowerCase()}: ${planTitle(d)}. Open ${APP_NAME} to say yes.`);
  /** The plan itself, in a text: what, which day, and the time when there is a real one. News, not a reminder to do something. */
  const tell = (d: DateEntry) => {
    const at = pacific(new Date());
    const day = planDay(d, at.ymd, at.minutes);
    const time = planTime(d);
    const spoken = day === "Tonight" || day === "Today" || day === "Tomorrow" ? day.toLowerCase() : day;
    // The place is said unless the title already names it ("Karaoke Night at the Vine").
    const title = planTitle(d);
    const place = d.where && !title.toLowerCase().includes(d.where.split(",")[0].trim().toLowerCase()) ? ` (${d.where})` : "";
    return send(`Date night is set for ${spoken}: ${title}${place}.${time ? ` ${time}.` : ""}`);
  };
  // Who a text would go to: the linked partner, or the second name in Settings.
  const tellName = jar.partner?.name ?? (settings.names[1].trim() || null);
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

  // With a plan, the home hero is the plan. The rating card shows the date just
  // rated until it has faded, so the card never swaps under a finger.
  const planDayText = lead ? planDay(lead.d, today, pacific(now).minutes) : "";
  const plan = lead
    ? {
        headline: `${planDayText}: ${planTitle(lead.d)}`,
        // Two stops are shown each on its own under the day, never as one run-on headline.
        stops: lead.d.then ? planStops(lead.d, [lead.d.where, planTime(lead.d)].filter(Boolean).join(" · ") || null) : null,
        where: lead.d.where ?? (lead.d.group === "home" ? "At home" : null),
        time: planTime(lead.d),
        label:
          lead.kind === "asked"
            ? `${Who} wants to do this`
            : lead.kind === "waiting"
              ? `Waiting for ${who}`
              : lead.kind === "declined"
                ? `${Who} passed on this one`
                : mine(lead.d)
                  ? "Locked in"
                  : `Locked in by ${who}`,
      }
    : null;
  // A plan (not a question still waiting on an answer) takes over the home screen, until "Plan another date".
  const lockedView = !result && tab === "jar" && lead?.kind === "plan" && !another;
  const planAdd = lead?.kind === "plan" ? stopsFor(lead.d) : null;
  const rateShown = rated ?? toRate;
  // The date just rated, as it stands now (its photos are counted on the card).
  const ratedDate = rated ? dates.find((d) => d.id === rated.id) : undefined;
  const ratedPhotos = ratedDate?.photos?.length ?? 0;

  // ---- render -----------------------------------------------------------------

  return (
    <main ref={shell} className="shell" data-tabs={!result} data-settling={settling || undefined} data-mood={result || (lead && !another) ? "candle" : "dusk"}>
      {!result && tab !== "jar" && <div className="top-scrim" aria-hidden="true" />}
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
          <button type="button" className="icon-btn" aria-label="Settings" onClick={() => setSheet("settings")}>
            <SettingsIcon aria-hidden="true" />
          </button>
        </div>
      </header>

      {(result || tab === "jar") && (
        <WeatherStrip label={strip.label} wx={strip.wx} sunsetMin={strip.sun.sunsetMin} sunIsLive={strip.sun.live} state={wxState} evening={strip.evening} />
      )}

      {!result && tab === "on" && (
        <div className="view" data-leaving={viewLeaving}>
          <AgendaView pool={pool} today={today} forecast={forecast} span={span} onSpan={setSpan} pick={agendaPick} onPick={setAgendaPick} reach={reach} onReach={setReach} onOpen={openDetail} saved={savedSet} />
        </div>
      )}

      {!result && tab === "dates" && (
        <div className="view" data-leaving={viewLeaving}>
          <DatesView
            dates={dates}
            today={today}
            onRate={rate}
            onRemove={removeDate}
            onSurprise={() => void run("surprise")}
            locating={locating !== null}
            me={jar.me}
            partner={partnerName}
            onAnswer={answer}
            saved={savedList}
            onOpenSaved={openDetail}
            onUnsave={unsave}
            onNote={(id, note) => jar.mutate({ t: "date.note", dateId: id, note })}
            onAddPhotos={addPhotos}
            onRemovePhoto={removePhoto}
            stopsFor={stopsFor}
          />
        </div>
      )}

      {result || tab !== "jar" ? null : (
        <div className="view" data-leaving={viewLeaving}>
          {lockedView && lead && plan ? (
            <LockedIn
              key={lead.d.id}
              d={lead.d}
              day={planDayText}
              label={plan.label}
              time={plan.time}
              idea={planAdds[lead.d.id]?.main ?? null}
              add={planAdd}
              enter={heroEnter}
              tellName={mine(lead.d) ? tellName : null}
              onTell={() => void tell(lead.d)}
              onStops={() => setPlanStopsOpen(true)}
              onAnother={() => {
                setHeroEnter("fade");
                setAnother(true);
              }}
              onCancel={() => cancelPlan(lead.d.id)}
            />
          ) : lead && plan && !another ? (
            <section
              className="hero plan"
              key={`${lead.d.id}:${lead.kind}`}
              data-enter={heroEnter ?? undefined}
              data-kind={lead.kind}
              data-long={!plan.stops && plan.headline.length > 34}
              style={groupVars(lead.d.group)}
              aria-labelledby="plan-headline"
            >
              <p className="plan-label" style={step(0)}>
                {lead.kind === "asked" ? <Heart aria-hidden="true" /> : <Hourglass aria-hidden="true" />}
                {plan.label}
              </p>
              <h1 id="plan-headline" style={step(1)} aria-label={plan.stops ? plan.headline : undefined}>
                {plan.stops ? planDayText : plan.headline}
              </h1>
              {plan.stops && <Stops stops={plan.stops} style={step(2)} />}
              {!plan.stops && (plan.where || plan.time) && (
                <p className="plan-facts" style={step(2)}>
                  {plan.where && <span>{plan.where}</span>}
                  {plan.time && <span className="plan-time">{plan.time}</span>}
                </p>
              )}
              {lead.kind === "asked" && (
                <div className="plan-actions" style={step(3)}>
                  <button type="button" className="btn btn-primary btn-small" onClick={() => answer(lead.d, true)}>
                    <Check aria-hidden="true" />
                    Yes, lock it in
                  </button>
                  <button type="button" className="btn btn-quiet btn-small" onClick={() => answer(lead.d, false)}>
                    Not this one
                  </button>
                  {lead.d.url && (
                    <a className="plan-more" href={lead.d.url} target="_blank" rel="noopener noreferrer">
                      See the listing first
                    </a>
                  )}
                </div>
              )}
              {lead.kind === "waiting" && (
                <div className="plan-actions" style={step(3)}>
                  <button type="button" className="btn btn-quiet btn-small" onClick={() => void nudge(lead.d)}>
                    <Send aria-hidden="true" />
                    Text {who}
                  </button>
                  <button type="button" className="plan-cancel" onClick={() => cancelPlan(lead.d.id)}>
                    Take it back
                  </button>
                </div>
              )}
              {lead.kind === "declined" && (
                <div className="plan-actions" style={step(3)}>
                  <button
                    type="button"
                    className="btn btn-quiet btn-small"
                    onClick={() => {
                      setHeroEnter("fade");
                      jar.mutate({ t: "date.remove", dateId: lead.d.id });
                    }}
                  >
                    OK
                  </button>
                </div>
              )}
            </section>
          ) : (
          <section className="hero" key="ask" data-enter={heroEnter ?? undefined}>
            {askLabel && (
              <p className="hero-label" data-night={jarNight || undefined}>
                {jarNight && <JarMark />}
                {askLabel}
              </p>
            )}
            <h1>
              What are we doing <em>{whenWords}</em>?
            </h1>
            {/* What the jar does, said until the first date is in. After that it is known, and the question stands alone. */}
            {dates.length === 0 && <p>{APP_TAGLINE}</p>}
          </section>
          )}

          {rateShown && (
            <section
              className="rate-card"
              key={rateShown.id}
              data-state={rated ? (rated.gone ? "gone" : rated.step === "note" ? "note" : "noted") : undefined}
              aria-hidden={rated?.gone || undefined}
              aria-label="Rate your last date"
            >
              {rated && rated.rating !== "nope" ? (
                <>
                  <p role="status">{RATED_WORDS[rated.rating]}</p>
                  <NoteForm
                    label={`One line about ${rated.title}`}
                    placeholder="A line to remember it"
                    leading={
                      ratedDate && (
                        // Like a message box: pictures go in from the left, words in the middle.
                        <AddPhotos
                          className="note-photo"
                          label={ratedPhotos > 0 ? `${ratedPhotos} added. Add more photos` : "Add photos"}
                          onOpen={() => rateTimer.current && clearTimeout(rateTimer.current)}
                          onCancel={() => fadeRated(NOTE_WAIT_MS)}
                          onFiles={(files) => void addPhotos(ratedDate, files).then(() => fadeRated(NOTE_WAIT_MS))}
                        >
                          <ImagePlus aria-hidden="true" />
                          {ratedPhotos > 0 && <b>{ratedPhotos}</b>}
                        </AddPhotos>
                      )
                    }
                    onSave={keepNote}
                    onFocus={() => rateTimer.current && clearTimeout(rateTimer.current)}
                    onBlur={(empty) => empty && rated.step === "note" && fadeRated(NOTE_LEFT_MS)}
                  />
                </>
              ) : (
                <>
                  <p>
                    How was <strong>{rateShown.title}</strong>?
                  </p>
                  <div className="rate-row">
                    {RATINGS.map((r) => (
                      <button key={r} type="button" className="chip" disabled={Boolean(rated)} onClick={() => toRate && rateHere(toRate, r)}>
                        {RATING_LABELS[r]}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {rated && rated.step !== "note" && (
                <p className="rate-ack" role="status">
                  {rated.step === "kept" ? "Kept." : RATED_WORDS[rated.rating]}
                </p>
              )}
            </section>
          )}

          {/* A locked-in date has its own screen, with no question and so no way to answer one. */}
          {!lockedView && (
          <div className="actions">
            {/* Under a question from the other phone, picking again steps back to quiet. */}
            <button type="button" className={`btn ${lead && !another ? "btn-quiet" : "btn-primary"}`} onClick={() => void run("surprise")} aria-busy={locating !== null}>
              <Working on={locating !== null}>Surprise us</Working>
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setSheet("filters")}>
              Plan a date
            </button>
            {another && lead?.kind === "plan" ? (
              // The way back to the plan that is already locked in.
              <button
                type="button"
                className="quiet-line"
                onClick={() => {
                  setHeroEnter("fade");
                  setAnother(false);
                }}
              >
                <span>
                  <strong>
                    {planDayText}: {lead.d.title}
                  </strong>{" "}
                  is locked in
                </span>
              </button>
            ) : ending ? (
              // Something the two of you saved is about to end. Said once, quietly, and only because it is true.
              <button type="button" className="quiet-line" onClick={() => openDetail(ending.next)}>
                <span>
                  <Heart aria-hidden="true" />
                  <strong>{ending.idea.title}</strong>
                  {" · "}
                  {ending.next.type === "event" ? `${dayLabel(ending.next.date, today)}, ${ending.next.timely.lastChanceLabel!.charAt(0).toLowerCase()}${ending.next.timely.lastChanceLabel!.slice(1)}` : ending.next.timely.lastChanceLabel}
                </span>
              </button>
            ) : !lead && ritual && !jarNight ? (
              <div className="quiet-line">Jar night is {ritualText(ritual).replace(/s at /, " at ")}</div>
            ) : !lead ? (
              // Where the ideas come from, so a phone opened from a sent link sees its city at once. A home
              // address is optional (Settings): the city's own square stands in until one is set. A tap opens
              // the city sheet: another city, or ask for one that is not in yet.
              <button type="button" className="quiet-line city-line" aria-haspopup="dialog" onClick={() => setSheet("city")}>
                <MapPin aria-hidden="true" />
                <span>Around {said(area).name}</span>
                <ChevronDown aria-hidden="true" />
              </button>
            ) : (
              <div className="quiet-line" aria-hidden="true" />
            )}
          </div>
          )}
        </div>
      )}

      {result && (
        <div
          className="view result"
          data-leaving={viewLeaving}
          data-bar={(result.mode === "surprise" && result.current !== null) || (result.mode === "three" && result.three.length > 0)}
          data-enter={result.mode === "surprise" ? result.enter : undefined}
          onPointerDown={skipReveal}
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
              <div className="draw">
                {/* Its own key: it sits beside the card, which is keyed by the same idea. */}
                {result.enter === "draw" && <JarDraw key={`jar:${result.current.id}`} group={result.current.kind.group} />}
                <BigCard
                  key={result.current.id}
                  c={result.current}
                  today={result.today}
                  dayLabel={strip.label}
                  enter={result.enter}
                  leaving={cardLeaving}
                  onMore={() => openDetail(result.current!)}
                  add={drawn}
                  onStops={() => setStopsOpen(true)}
                  saved={savedSet.has(result.current.refId)}
                  onSave={() => toggleSave(result.current!)}
                />
              </div>
              <ActionBar
                label="Rerolls, one each"
                pill={(i) => (result.rerolled[i] ? `${names[i]} rerolled` : `${names[i]}: reroll`)}
                used={result.rerolled}
                onUse={reroll}
                spentLine="That’s both rerolls. This is the one."
              >
                <button type="button" className="btn btn-primary" onClick={() => lockIn(result.current!, drawn.added)}>
                  {jar.asks ? `Send to ${who}` : "Lock it in"}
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
                  <MiniCard
                    key={c.id}
                    c={c}
                    today={result.today}
                    dayLabel={strip.label}
                    index={i}
                    reason={threeReasons.each[i]}
                    offer={stackOf(c).added ?? stackOf(c).slots[0]?.options[0] ?? null}
                    paired={stackOf(c).added !== null}
                    onOpen={() => openDetail(c)}
                  />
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
        locating={locating}
        startLabel={area.start.label}
        homeSet={Boolean(home)}
      />
      <CitySheet
        open={sheet === "city"}
        onOpenChange={(open) => setSheet(open ? "city" : null)}
        current={area.id}
        areas={catalog.areas}
        onPick={(next) => {
          chooseArea(next.id);
          window.location.assign(next.href);
        }}
        onShare={() => setSheet("share")}
      />
      <ShareSheet open={sheet === "share"} onOpenChange={(open) => setSheet(open ? "share" : null)} current={area.id} areas={catalog.areas} />
      <SettingsSheet
        open={sheet === "settings"}
        onOpenChange={(open) => setSheet(open ? "settings" : null)}
        settings={settings}
        foodFamilies={foodFamilies}
        area={area}
        areas={catalog.areas}
        onShare={() => setSheet("share")}
        onArea={(next) => {
          chooseArea(next.id);
          window.location.assign(next.href);
        }}
        jar={jar}
        ritual={ritual}
        onRitual={(next) => jar.mutate({ t: "ritual", ritual: next })}
        onChange={(next) => {
          // The usual distance, day and time of day are also where a search starts.
          const starts = defaultFilters(next);
          if (next.distance !== settings.distance) setFilters({ ...filters, distance: next.distance });
          if (next.usualWhen !== settings.usualWhen || next.usualTime !== settings.usualTime) {
            setFilters({ ...filters, distance: next.distance, when: starts.when, date: undefined, timeOfDay: starts.timeOfDay });
          }
          setSettings(next);
        }}
      />
      <StopSheet open={stopsOpen && Boolean(result?.current)} onOpenChange={setStopsOpen} title={result?.current?.title ?? ""} add={drawn} />
      {lockedView && lead && planAdd && <StopSheet open={planStopsOpen} onOpenChange={setPlanStopsOpen} title={lead.d.title} add={planAdd} />}
      <DetailSheet
        key={detail?.id ?? "none"}
        c={detail}
        today={result?.today ?? today}
        open={detailOpen}
        onOpenChange={setDetailOpen}
        add={opened}
        onLock={(c) => lockIn(c, opened.added)}
        onNever={never}
        full={!result}
        askName={jar.asks ? who : null}
        saved={detail ? savedSet.has(detail.refId) : false}
        onSave={toggleSave}
        transit={area.transit}
      />
      <TabBar tab={tab} onChange={goTab} datesDot={Boolean(toRate) || askedOfMe.length > 0} hidden={Boolean(result)} />
      {/* Says "Locked in" for screen readers, now that there is no toast. */}
      <p className="sr-only" role="status">
        {announce}
      </p>
    </main>
  );
}
