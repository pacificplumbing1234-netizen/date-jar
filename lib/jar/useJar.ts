"use client";

// The phone's side of a shared jar.
//
// Every change to the dates or the never list goes through `mutate`, linked or
// not: it is applied here at once with the same rules the server uses
// (lib/jar/doc.ts), so the screen never waits on the network. When the phone
// is linked the change also joins a small queue that is sent as soon as there
// is a connection, and the answer (the jar as both phones now have it) replaces
// what is on screen. The phone asks for news when it is opened, when it comes
// back to the front, and every half minute while it is in view.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { dayLabel } from "../picker/time";
import type { DateEntry } from "../picker/types";
import { applyOp, asksFirst, isPlan, type DecideMode, type JarDoc, type JarOp, type JarView } from "./doc";

/** What this phone keeps about its link. The key never leaves it except to prove who is asking. */
export interface Link {
  jarId: string;
  key: string;
  me: string;
  version: number;
  members: { id: string; name: string }[];
  decide: DecideMode;
  feed: string;
}

type Change = JarOp extends infer O ? (O extends { id: string } ? Omit<O, "id"> : never) : never;
export type JoinResult = "ok" | "bad-code" | "slow-down" | "offline";

export interface News {
  title: string;
  description?: string;
}

export interface Jar {
  /** this deployment can link phones at all */
  available: boolean;
  link: Link | null;
  /** this phone's member id, or "" when it is not linked */
  me: string;
  /** the other one, once they have joined */
  partner: { id: string; name: string } | null;
  decide: DecideMode;
  /** true while a lock-in has to be answered by the other one first */
  asks: boolean;
  mutate: (change: Change) => void;
  /** A code for the other phone. Makes the jar first when this phone has none. */
  invite: () => Promise<{ code: string; hours: number } | "slow-down" | "offline">;
  join: (code: string) => Promise<JoinResult>;
  leave: () => Promise<void>;
  /** ask the server for news now */
  refresh: () => void;
}

const KEYS = { link: "datejar:link", outbox: "datejar:outbox" } as const;
const POLL_MS = 25_000;

function read<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function write(key: string, value: unknown): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or blocked: it simply does not persist
  }
}

function loadLink(): Link | null {
  const l = read<Link>(KEYS.link);
  return l && typeof l.jarId === "string" && typeof l.key === "string" && typeof l.me === "string" && Array.isArray(l.members) ? l : null;
}
const loadOutbox = (): JarOp[] => {
  const o = read<JarOp[]>(KEYS.outbox);
  return Array.isArray(o) ? o : [];
};

async function call(action: string, body: Record<string, unknown>): Promise<{ status: number; data: Record<string, unknown> }> {
  try {
    const res = await fetch("/api/jar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({ action, ...body }),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: res.status, data };
  } catch {
    return { status: 0, data: {} }; // no connection
  }
}

const opId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** What changed because of the other one, in words. At most a few: nobody wants a wall of toasts. */
export function newsFrom(prev: DateEntry[], next: DateEntry[], me: string, name: string, today: string): News[] {
  const partner = name.charAt(0).toUpperCase() + name.slice(1); // every line here starts with the name
  const mine = (d: DateEntry) => !d.by || d.by === me;
  const before = new Map(prev.map((d) => [d.id, d]));
  const after = new Set(next.map((d) => d.id));
  const out: News[] = [];
  const when = (d: DateEntry) => `${dayLabel(d.date, today)}: ${d.title}`;
  for (const d of next) {
    const was = before.get(d.id);
    if (!was) {
      if (mine(d) || d.date < today) continue;
      if (d.ask === "waiting") out.push({ title: `${partner} has an idea`, description: when(d) });
      else if (isPlan(d) && d.status === "planned") out.push({ title: `${partner} locked in a date`, description: when(d) });
    } else if (was.ask === "waiting" && mine(was)) {
      if (!d.ask) out.push({ title: `${partner} said yes`, description: when(d) });
      else if (d.ask === "declined") out.push({ title: `${partner} passed on that one`, description: d.title });
    }
  }
  for (const d of prev) {
    if (!after.has(d.id) && isPlan(d) && d.status === "planned" && d.date >= today) out.push({ title: `${partner} cancelled a plan`, description: when(d) });
  }
  return out.slice(0, 3);
}

export function useJar(opts: {
  available: boolean;
  dates: DateEntry[];
  nevers: string[];
  /** this phone's own name for itself, from Settings */
  name: string;
  /** what to call the other one when they have not set a name */
  partnerFallback: string;
  today: string;
  onState: (dates: DateEntry[], nevers: string[]) => void;
  onNews: (news: News) => void;
}): Jar {
  const { available } = opts;
  const [link, setLinkState] = useState<Link | null>(() => (available ? loadLink() : null));
  const linkRef = useRef(link);
  // The newest of everything, for callbacks that outlive a render.
  const live = useRef(opts);
  useEffect(() => {
    live.current = opts;
  });
  const state = useRef({ dates: opts.dates, nevers: opts.nevers, removed: [] as DateEntry[] });
  useEffect(() => {
    state.current.dates = opts.dates;
    state.current.nevers = opts.nevers;
  }, [opts.dates, opts.nevers]);
  const running = useRef(false);
  const again = useRef(false);

  const setLink = useCallback((next: Link | null) => {
    linkRef.current = next;
    setLinkState(next);
    write(KEYS.link, next);
    if (!next) write(KEYS.outbox, null);
  }, []);

  /** The jar as this phone sees it right now, in the shape the shared rules work on. */
  const localDoc = (l: Link | null, dates: DateEntry[], nevers: string[]): JarDoc => ({
    members: (l?.members ?? []).map((m) => ({ ...m, keyHash: "", joinedAt: "" })),
    decide: l?.decide ?? "either",
    dates,
    nevers,
    removed: state.current.removed,
    seen: [],
  });

  const show = useCallback((dates: DateEntry[], nevers: string[]) => {
    state.current.dates = dates;
    state.current.nevers = nevers;
    live.current.onState(dates, nevers);
  }, []);

  const partnerName = (l: Link | null) => l?.members.find((m) => m.id !== l.me)?.name.trim() || live.current.partnerFallback;

  /** The server's answer becomes what is on screen, with anything still queued here laid back on top. */
  const takeView = useCallback(
    (view: JarView, base: Link, tell: boolean) => {
      const pending = loadOutbox();
      let doc = localDoc({ ...base, members: view.members, decide: view.decide }, view.dates, view.nevers);
      for (const op of pending) doc = applyOp(doc, view.me, op);
      const next: Link = { ...base, me: view.me, version: view.version, members: doc.members.map((m) => ({ id: m.id, name: m.name })), decide: doc.decide, feed: view.feed };
      const news = tell ? newsFrom(state.current.dates, doc.dates, view.me, partnerName(next), live.current.today) : [];
      // The moment the other phone joins.
      if (tell && base.members.length < 2 && next.members.length >= 2) news.unshift({ title: `Linked with ${partnerName(next)}`, description: "Your dates and the never list are now shared." });
      // And the moment it leaves.
      if (tell && base.members.length >= 2 && next.members.length < 2) {
        const gone = partnerName(base);
        news.unshift({ title: `${gone.charAt(0).toUpperCase()}${gone.slice(1)} unlinked`, description: "Your dates are still here." });
      }
      state.current.removed = doc.removed;
      setLink(next);
      show(doc.dates, doc.nevers);
      for (const n of news) live.current.onNews(n);
    },
    [setLink, show],
  );

  /** Send what is queued, or ask for news. One at a time; a call made meanwhile runs right after. */
  const pump = useCallback(async () => {
    if (running.current) {
      again.current = true;
      return;
    }
    running.current = true;
    try {
      do {
        again.current = false;
        const l = linkRef.current;
        if (!l) break;
        const sent = loadOutbox();
        const auth = { jarId: l.jarId, key: l.key };
        const res = sent.length > 0 ? await call("ops", { ...auth, ops: sent }) : await call("sync", { ...auth, version: l.version });
        if (linkRef.current?.jarId !== l.jarId) break; // unlinked while this was in the air
        if (res.status === 401) {
          setLink(null);
          live.current.onNews({ title: "This phone is no longer linked", description: "Your dates are still saved here." });
          break;
        }
        if (res.status !== 200) break; // offline, or the server is having a moment: the queue keeps
        if (sent.length > 0) {
          const done = new Set(sent.map((o) => o.id));
          write(KEYS.outbox, loadOutbox().filter((o) => !done.has(o.id)));
        }
        if (res.data.view) takeView(res.data.view as JarView, linkRef.current ?? l, true);
        if (loadOutbox().length > 0) again.current = true;
      } while (again.current);
    } finally {
      running.current = false;
    }
  }, [setLink, takeView]);

  const mutate = useCallback(
    (change: Change) => {
      const l = linkRef.current;
      const op = { ...change, id: opId() } as JarOp;
      const before = localDoc(l, state.current.dates, state.current.nevers);
      const after = applyOp(before, l?.me ?? "", op);
      state.current.removed = after.removed;
      if (after.dates !== before.dates || after.nevers !== before.nevers) show(after.dates, after.nevers);
      if (!l) return;
      if (after.decide !== l.decide || after.members.some((m, i) => m.name !== l.members[i]?.name)) {
        setLink({ ...l, decide: after.decide, members: after.members.map((m) => ({ id: m.id, name: m.name })) });
      }
      write(KEYS.outbox, [...loadOutbox(), op]);
      void pump();
    },
    [pump, setLink, show],
  );

  const adopt = useCallback(
    (data: Record<string, unknown>) => {
      const view = data.view as JarView;
      const base: Link = { jarId: String(data.jarId), key: String(data.key), me: view.me, version: view.version, members: view.members, decide: view.decide, feed: view.feed };
      write(KEYS.outbox, null);
      takeView(view, base, false);
      return base;
    },
    [takeView],
  );

  const invite = useCallback<Jar["invite"]>(async () => {
    let l = linkRef.current;
    if (!l) {
      const made = await call("create", { name: live.current.name, dates: state.current.dates, nevers: state.current.nevers });
      if (made.status === 429) return "slow-down";
      if (made.status !== 200) return "offline";
      l = adopt(made.data);
    }
    const res = await call("invite", { jarId: l.jarId, key: l.key });
    if (res.status === 429) return "slow-down";
    if (res.status !== 200) return "offline";
    return { code: String(res.data.code), hours: Number(res.data.hours) };
  }, [adopt]);

  const join = useCallback<Jar["join"]>(
    async (code) => {
      const old = linkRef.current;
      const res = await call("join", { code, name: live.current.name, dates: state.current.dates, nevers: state.current.nevers });
      if (res.status === 200) {
        adopt(res.data);
        // This phone had made a jar of its own while it waited: that one is left behind, so it is closed.
        if (old && old.jarId !== String(res.data.jarId)) void call("leave", { jarId: old.jarId, key: old.key });
        return "ok";
      }
      if (res.status === 429) return "slow-down";
      return res.status === 0 || res.status >= 500 ? "offline" : "bad-code";
    },
    [adopt],
  );

  const leave = useCallback<Jar["leave"]>(async () => {
    const l = linkRef.current;
    if (!l) return;
    setLink(null); // at once: the phone is its own again whatever the network does
    await call("leave", { jarId: l.jarId, key: l.key });
  }, [setLink]);

  const refresh = useCallback(() => void pump(), [pump]);

  // News when the app opens, comes back to the front or back online, and every half minute while in view.
  const linked = Boolean(link);
  useEffect(() => {
    if (!linked) return;
    const tick = () => document.visibilityState === "visible" && void pump();
    tick();
    const id = setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("online", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("online", tick);
    };
  }, [linked, pump]);

  // The name in Settings is the name the other phone sees.
  const myName = link?.members.find((m) => m.id === link.me)?.name;
  useEffect(() => {
    if (linked && myName !== undefined && myName !== opts.name.trim().slice(0, 20)) mutate({ t: "name", name: opts.name });
  }, [linked, mutate, myName, opts.name]);

  return useMemo<Jar>(() => {
    const other = link?.members.find((m) => m.id !== link.me) ?? null;
    return {
      available,
      link,
      me: link?.me ?? "",
      partner: other ? { id: other.id, name: other.name.trim() || opts.partnerFallback } : null,
      decide: link?.decide ?? "either",
      asks: link ? asksFirst(link) : false,
      mutate,
      invite,
      join,
      leave,
      refresh,
    };
  }, [available, invite, join, leave, link, mutate, opts.partnerFallback, refresh]);
}
