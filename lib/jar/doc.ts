// The shared jar: what two linked phones hold in common. One small document per
// couple (dates, the never list, how they decide), changed only by the named
// operations below. Everything here is pure, so the rules can be tested without
// a server: lib/jar/server.ts loads the document, applies operations and saves.
//
// Nothing about where anyone lives is in it. The home point stays on each phone.
import { GROUPS } from "../schema";
import { isYmd } from "../picker/time";
import type { PhotoRef } from "../picker/types";
import type { DateEntry, Rating } from "../picker/types";

export type DecideMode = "either" | "both";

/** An idea saved for later. Saved by what it is (a place, an event, a kind of home date), not by day. */
export interface SavedIdea {
  refId: string;
  refType: DateEntry["refType"];
  kindId: string;
  title: string;
  /** who saved it, on linked phones */
  by?: string;
  /** a dated event's last listed day (YYYY-MM-DD): once it has passed, the idea drops off the list */
  until?: string;
  /** when, ISO */
  at: string;
}

/**
 * Jar night: the one evening a week the two of you pick the next date. A named
 * day and time, because that is what turns an intention into a plan. It is the
 * picking that is scheduled, never the date itself.
 */
export interface Ritual {
  /** 0 Sunday to 6 Saturday */
  day: number;
  /** minutes after midnight, Pacific */
  minute: number;
}

export interface JarMember {
  id: string;
  /** SHA-256 of the phone's own key. The key itself is never stored. */
  keyHash: string;
  name: string;
  joinedAt: string;
}

export interface JarDoc {
  members: JarMember[];
  /** "either": one of us locks it in for both. "both": one asks, the other answers. */
  decide: DecideMode;
  dates: DateEntry[];
  nevers: string[];
  saved: SavedIdea[];
  ritual: Ritual | null;
  /** entries removed lately, so an Undo can put one back exactly as it was */
  removed: DateEntry[];
  /** ids of operations already applied, so a retry after a dropped connection changes nothing */
  seen: string[];
}

export type JarOp = { id: string } & (
  | { t: "date.put"; entry: DateEntry }
  | { t: "date.answer"; dateId: string; yes: boolean }
  | { t: "date.remove"; dateId: string }
  | { t: "date.restore"; dateId: string }
  | { t: "date.rate"; dateId: string; rating: Rating | null }
  | { t: "date.note"; dateId: string; note: string }
  | { t: "date.then"; dateId: string; then: DateEntry["then"] | null; mapsUrl: string | null; minutes?: number }
  | { t: "photo.add"; dateId: string; photo: PhotoRef }
  | { t: "photo.remove"; dateId: string; photoId: string }
  | { t: "save.add"; idea: SavedIdea }
  | { t: "save.remove"; refId: string }
  | { t: "ritual"; ritual: Ritual | null }
  | { t: "never.add"; key: string }
  | { t: "never.remove"; key: string }
  | { t: "decide"; mode: DecideMode }
  | { t: "name"; name: string }
);

/** What a phone is sent: the document without anyone's key. */
export interface JarView {
  version: number;
  me: string;
  members: { id: string; name: string }[];
  decide: DecideMode;
  dates: DateEntry[];
  nevers: string[];
  saved: SavedIdea[];
  ritual: Ritual | null;
  /** the shared calendar's address token */
  feed: string;
}

export const MAX_MEMBERS = 2;
const MAX_DATES = 400;
const MAX_NEVERS = 400;
/** Kept short on purpose: a list too long to get through is a list nobody starts on. */
const MAX_SAVED = 60;
export const NOTE_LENGTH = 140;
/** A date keeps its best few, not the whole camera roll: a set small enough to look through. */
export const MAX_PHOTOS = 12;
const KEEP_REMOVED = 20;
const KEEP_SEEN = 80;
const RATINGS: Rating[] = ["again", "good", "nope"];
const REF_TYPES: DateEntry["refType"][] = ["spot", "event", "recurring", "annual", "template"];

export function emptyDoc(): JarDoc {
  return { members: [], decide: "either", dates: [], nevers: [], saved: [], ritual: null, removed: [], seen: [] };
}

/** A jar saved before the saved list and jar night existed has neither: give it empty ones. */
export function normalize(doc: JarDoc): JarDoc {
  return { ...doc, saved: Array.isArray(doc.saved) ? doc.saved : [], ritual: doc.ritual ?? null };
}

// ---- what comes in from a phone is checked before it is kept ------------------

const str = (v: unknown, max: number): string | null => (typeof v === "string" && v.length > 0 && v.length <= max ? v : null);
const optStr = (v: unknown, max: number): string | null => (typeof v === "string" && v.length <= max ? v : null);
const link = (v: unknown): string | null => (typeof v === "string" && v.length <= 900 && /^https?:\/\//.test(v) ? v : null);

export function cleanName(v: unknown): string {
  return typeof v === "string" ? v.trim().slice(0, 20) : "";
}

export function cleanNever(v: unknown): string | null {
  return str(v, 120);
}

/** One line, as typed: trimmed, on one line, not longer than a short text. */
export function cleanNote(v: unknown): string {
  return typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, NOTE_LENGTH) : "";
}

/** What points at a photo. The id is made on the phone that added it: letters and digits only, so it is safe as a key anywhere. */
export function cleanPhoto(raw: unknown): PhotoRef | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const side = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 12000 ? v : null);
  const w = side(r.w);
  const h = side(r.h);
  if (typeof r.id !== "string" || !/^[a-z0-9]{12,40}$/.test(r.id) || w === null || h === null) return null;
  return { id: r.id, w, h, at: str(r.at, 40) ?? new Date(0).toISOString() };
}

function cleanPhotos(raw: unknown): PhotoRef[] {
  const out: PhotoRef[] = [];
  for (const one of Array.isArray(raw) ? raw.slice(0, MAX_PHOTOS * 2) : []) {
    const photo = cleanPhoto(one);
    if (photo && !out.some((x) => x.id === photo.id) && out.length < MAX_PHOTOS) out.push(photo);
  }
  return out;
}

/** Every photo a jar still points at, counting dates that can be brought back with Undo. */
export function photoIds(doc: JarDoc): Set<string> {
  const ids = new Set<string>();
  for (const d of [...doc.dates, ...doc.removed]) for (const ph of d.photos ?? []) ids.add(ph.id);
  return ids;
}

export function cleanRitual(v: unknown): Ritual | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  const day = r.day;
  const minute = r.minute;
  if (typeof day !== "number" || !Number.isInteger(day) || day < 0 || day > 6) return null;
  if (typeof minute !== "number" || !Number.isInteger(minute) || minute < 0 || minute >= 1440) return null;
  return { day, minute };
}

export function cleanSaved(raw: unknown): SavedIdea | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const refId = str(r.refId, 160);
  const kindId = str(r.kindId, 80);
  const title = str(r.title, 240);
  if (!refId || !kindId || !title || !REF_TYPES.includes(r.refType as DateEntry["refType"])) return null;
  const idea: SavedIdea = { refId, refType: r.refType as DateEntry["refType"], kindId, title, at: str(r.at, 40) ?? new Date(0).toISOString() };
  if (typeof r.until === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.until)) idea.until = r.until;
  return idea;
}

/** A date as a phone sent it, kept only if every field is the shape it should be. Never trusts `by` or `ask`. */
export function cleanEntry(raw: unknown): DateEntry | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = str(r.id, 200);
  const refId = str(r.refId, 160);
  const kindId = str(r.kindId, 80);
  const title = str(r.title, 240);
  if (!id || !refId || !kindId || !title || !isYmd(r.date)) return null;
  if (!REF_TYPES.includes(r.refType as DateEntry["refType"]) || !(GROUPS as readonly unknown[]).includes(r.group)) return null;
  const startMin = typeof r.startMin === "number" && r.startMin >= 0 && r.startMin < 1440 ? Math.round(r.startMin) : null;
  const entry: DateEntry = {
    id,
    date: r.date as string,
    createdAt: str(r.createdAt, 40) ?? new Date(0).toISOString(),
    refType: r.refType as DateEntry["refType"],
    refId,
    kindId,
    group: r.group as DateEntry["group"],
    title,
    where: optStr(r.where, 240),
    startMin,
    timeNote: optStr(r.timeNote, 240),
    url: link(r.url),
    mapsUrl: link(r.mapsUrl),
    status: r.status === "done" ? "done" : "planned",
  };
  if (typeof r.evening === "boolean") entry.evening = r.evening;
  if (typeof r.minutes === "number" && r.minutes >= 15 && r.minutes <= 1440) entry.minutes = Math.round(r.minutes);
  if (RATINGS.includes(r.rating as Rating)) entry.rating = r.rating as Rating;
  if (cleanNote(r.note)) entry.note = cleanNote(r.note);
  const photos = cleanPhotos(r.photos);
  if (photos.length > 0) entry.photos = photos;
  const then = cleanThen(r.then);
  if (then) entry.then = then;
  return entry;
}

/** The second stop of a date as a phone sent it, or null when it is not one. */
export function cleanThen(raw: unknown): NonNullable<DateEntry["then"]> | null {
  const t = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  const title = t ? str(t.title, 240) : null;
  if (!t || !title) return null;
  const then: NonNullable<DateEntry["then"]> = {
    title,
    label: optStr(t.label, 80) ?? "",
    order: t.order === "before" ? "before" : "after",
    where: optStr(t.where, 240),
    url: link(t.url),
  };
  if ((GROUPS as readonly unknown[]).includes(t.group)) then.group = t.group as DateEntry["group"];
  return then;
}

// ---- joining ---------------------------------------------------------------------

/** What a phone already had before it was linked, folded into the jar so nothing is lost. */
export function mergeSeed(doc: JarDoc, memberId: string, dates: unknown, nevers: unknown, saved: unknown = []): JarDoc {
  const have = new Set(doc.dates.map((d) => d.id));
  const added: DateEntry[] = [];
  // photos a joining phone had on a plan both phones already share
  const both = new Map<string, PhotoRef[]>();
  for (const raw of Array.isArray(dates) ? dates.slice(0, MAX_DATES) : []) {
    const e = cleanEntry(raw);
    if (!e || have.has(e.id)) continue;
    const mine = (e.photos ?? []).map((ph) => ({ ...ph, by: memberId }));
    // The same plan made on both phones before linking is one plan. It keeps the photos from both.
    const twin = doc.dates.find((d) => d.refId === e.refId && d.date === e.date);
    if (twin) {
      const fresh = mine.filter((ph) => !(twin.photos ?? []).some((x) => x.id === ph.id));
      if (fresh.length > 0) both.set(twin.id, [...(twin.photos ?? []), ...fresh].slice(0, MAX_PHOTOS));
      continue;
    }
    have.add(e.id);
    added.push({ ...e, by: memberId, ...(mine.length > 0 ? { photos: mine } : {}) });
  }
  const more = (Array.isArray(nevers) ? nevers : []).map(cleanNever).filter((k): k is string => k !== null);
  const kept = new Set(doc.saved.map((x) => x.refId));
  const ideas: SavedIdea[] = [];
  for (const raw of Array.isArray(saved) ? saved.slice(0, MAX_SAVED) : []) {
    const idea = cleanSaved(raw);
    if (!idea || kept.has(idea.refId)) continue;
    kept.add(idea.refId);
    ideas.push({ ...idea, by: memberId });
  }
  return {
    ...doc,
    dates: [...doc.dates.map((d) => (both.has(d.id) ? { ...d, photos: both.get(d.id) } : d)), ...added].slice(-MAX_DATES),
    nevers: [...new Set([...doc.nevers, ...more])].slice(-MAX_NEVERS),
    saved: [...doc.saved, ...ideas].slice(-MAX_SAVED),
  };
}

/**
 * A second phone joins. A jar holds two: when it is already full (a new phone
 * replacing an old one), the newcomer takes the place of whoever did not send
 * the invite.
 */
export function addMember(doc: JarDoc, member: JarMember, inviterId: string | null): JarDoc {
  let members = doc.members.filter((m) => m.id !== member.id);
  if (members.length >= MAX_MEMBERS) members = members.filter((m) => m.id === inviterId).slice(0, MAX_MEMBERS - 1);
  return { ...doc, members: [...members, member] };
}

export function removeMember(doc: JarDoc, memberId: string): JarDoc {
  return { ...doc, members: doc.members.filter((m) => m.id !== memberId) };
}

/** True while both of us have to say yes: the mode is on and there are two of us. */
export function asksFirst(doc: { decide: DecideMode; members: unknown[] }): boolean {
  return doc.decide === "both" && doc.members.length >= MAX_MEMBERS;
}

// ---- the operations ----------------------------------------------------------------

/** One change, by one member. Returns the document unchanged when the change does not apply. */
export function applyOp(doc: JarDoc, me: string, op: JarOp): JarDoc {
  if (!op || typeof op.id !== "string" || op.id.length === 0 || op.id.length > 60 || doc.seen.includes(op.id)) return doc;
  const next = change(doc, me, op);
  return { ...next, seen: [...next.seen, op.id].slice(-KEEP_SEEN) };
}

function change(doc: JarDoc, me: string, op: JarOp): JarDoc {
  const withDate = (id: string, f: (d: DateEntry) => DateEntry | null): JarDoc => ({
    ...doc,
    dates: doc.dates.flatMap((d) => {
      if (d.id !== id) return [d];
      const out = f(d);
      return out ? [out] : [];
    }),
  });

  switch (op.t) {
    case "date.put": {
      const e = cleanEntry(op.entry);
      if (!e || doc.dates.some((d) => d.id === e.id)) return doc;
      const entry: DateEntry = { ...e, status: "planned", by: me };
      delete entry.rating;
      if (asksFirst(doc)) entry.ask = "waiting";
      // One plan per idea per day: asking or locking the same thing again replaces it.
      const kept = doc.dates.filter((d) => !(d.refId === e.refId && d.date === e.date && d.status !== "done"));
      // Saved for later has done its job once the idea is picked: it comes off the list.
      return { ...doc, dates: [...kept, entry].slice(-MAX_DATES), saved: doc.saved.filter((x) => x.refId !== e.refId) };
    }
    case "date.answer":
      // Only the one who was asked can answer, and only while it waits.
      return withDate(op.dateId, (d) => {
        if (d.ask !== "waiting" || d.by === me) return d;
        if (!op.yes) return { ...d, ask: "declined" };
        const plan = { ...d };
        delete plan.ask;
        return plan;
      });
    case "date.remove": {
      const gone = doc.dates.find((d) => d.id === op.dateId);
      if (!gone) return doc;
      return { ...doc, dates: doc.dates.filter((d) => d.id !== gone.id), removed: [...doc.removed, gone].slice(-KEEP_REMOVED) };
    }
    case "date.restore": {
      const back = doc.removed.find((d) => d.id === op.dateId);
      if (!back || doc.dates.some((d) => d.id === back.id)) return doc;
      return { ...doc, dates: [...doc.dates, back], removed: doc.removed.filter((d) => d.id !== back.id) };
    }
    case "date.rate":
      return withDate(op.dateId, (d) => {
        if (d.ask) return d; // only a real plan can be rated
        const rated: DateEntry = { ...d, status: "done" };
        if (op.rating && RATINGS.includes(op.rating)) rated.rating = op.rating;
        else delete rated.rating;
        return rated;
      });
    case "date.then":
      // The second stop of a plan still ahead: added, changed or taken off, by either of the two.
      // The first stop, who locked it in and everything kept about the date stay as they are.
      return withDate(op.dateId, (d) => {
        if (d.ask || d.status === "done") return d;
        const next: DateEntry = { ...d, mapsUrl: link(op.mapsUrl) };
        const then = cleanThen(op.then);
        if (then) next.then = then;
        else delete next.then;
        if (typeof op.minutes === "number" && op.minutes >= 15 && op.minutes <= 1440) next.minutes = Math.round(op.minutes);
        return next;
      });
    case "date.note":
      // A line about a date that happened (or is about to): never about something still only asked.
      return withDate(op.dateId, (d) => {
        if (d.ask) return d;
        const note = cleanNote(op.note);
        const next: DateEntry = { ...d };
        if (note) next.note = note;
        else delete next.note;
        return next;
      });
    case "photo.add": {
      const photo = cleanPhoto(op.photo);
      if (!photo) return doc;
      return withDate(op.dateId, (d) => {
        // Photos belong to a real plan, and a date keeps only so many.
        const had = d.photos ?? [];
        if (d.ask || had.length >= MAX_PHOTOS || had.some((x) => x.id === photo.id)) return d;
        return { ...d, photos: [...had, me ? { ...photo, by: me } : photo] };
      });
    }
    case "photo.remove":
      return withDate(op.dateId, (d) => {
        const left = (d.photos ?? []).filter((x) => x.id !== op.photoId);
        if (left.length === (d.photos ?? []).length) return d;
        const next: DateEntry = { ...d };
        if (left.length > 0) next.photos = left;
        else delete next.photos;
        return next;
      });
    case "save.add": {
      const idea = cleanSaved(op.idea);
      if (!idea || doc.saved.some((x) => x.refId === idea.refId)) return doc;
      // On a phone that is not linked there is nobody to name.
      return { ...doc, saved: [...doc.saved, me ? { ...idea, by: me } : idea].slice(-MAX_SAVED) };
    }
    case "save.remove":
      return { ...doc, saved: doc.saved.filter((x) => x.refId !== op.refId) };
    case "ritual":
      return { ...doc, ritual: op.ritual === null ? null : (cleanRitual(op.ritual) ?? doc.ritual) };
    case "never.add": {
      const key = cleanNever(op.key);
      if (!key || doc.nevers.includes(key)) return doc;
      // Never beats saved: the idea leaves the saved list too.
      return { ...doc, nevers: [...doc.nevers, key].slice(-MAX_NEVERS), saved: doc.saved.filter((x) => x.refId !== key && `kind:${x.kindId}` !== key) };
    }
    case "never.remove":
      return { ...doc, nevers: doc.nevers.filter((k) => k !== op.key) };
    case "decide": {
      if (op.mode !== "either" && op.mode !== "both") return doc;
      // Going back to "either of us" settles what was waiting: it is a plan now.
      const dates =
        op.mode === "either"
          ? doc.dates.map((d) => {
              if (d.ask !== "waiting") return d;
              const plan = { ...d };
              delete plan.ask;
              return plan;
            })
          : doc.dates;
      return { ...doc, decide: op.mode, dates };
    }
    case "name":
      return { ...doc, members: doc.members.map((m) => (m.id === me ? { ...m, name: cleanName(op.name) } : m)) };
    default:
      return doc;
  }
}

export function viewFor(doc: JarDoc, me: string, version: number, feed: string): JarView {
  return {
    version,
    me,
    members: doc.members.map((m) => ({ id: m.id, name: m.name })),
    decide: doc.decide,
    dates: doc.dates,
    nevers: doc.nevers,
    saved: doc.saved,
    ritual: doc.ritual,
    feed,
  };
}

// ---- reading the shared dates, on either side ----------------------------------------

/** A real plan or a past date: what the picker, the home screen and the calendar count. */
export const isPlan = (d: DateEntry): boolean => !d.ask;
