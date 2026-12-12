"use client";

// Photos on a date: adding them, taking them off, and keeping two linked
// phones in step.
//
// A photo is kept on the phone the moment it is picked (lib/photos/local.ts)
// and the date is told to point at it (a `photo.add` change, shared like any
// other). That is the whole story on one phone. On linked phones the picture
// then follows: this phone sends what the other does not have, and fetches
// what it is missing, quietly and whenever there is a connection. Nothing
// waits on that: a photo is "added" as soon as it is on this phone.
import { useCallback, useEffect, useMemo, useRef } from "react";
import { MAX_PHOTOS } from "../jar/doc";
import type { Jar } from "../jar/useJar";
import type { DateEntry, PhotoRef } from "../picker/types";
import { refresh } from "./cache";
import { prepare, thumbOf } from "./image";
import { deletePhotos, getFull, keepSafe, listPhotos, markSent, putPhoto } from "./local";

export interface AddResult {
  added: number;
  /** picked, but the date was already full */
  over: number;
  /** files this phone could not read as pictures */
  unread: number;
}

export interface Photos {
  add: (date: DateEntry, files: File[]) => Promise<AddResult>;
  remove: (dateId: string, photoId: string) => void;
  /** Undo for remove: the picture is still on this phone, so the date can point at it again. */
  putBack: (dateId: string, photo: PhotoRef) => void;
}

const RETRY_MS = 30_000;
/** Do not ask the server for the same missing picture more often than this. */
const ASK_AGAIN_MS = 20_000;

const newId = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => (b % 36).toString(36)).join("") + Date.now().toString(36);
};

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}

const post = (body: Record<string, unknown>) =>
  fetch("/api/jar/photo", { method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", body: JSON.stringify(body) });

export function usePhotos(opts: { dates: DateEntry[]; jar: Jar }): Photos {
  const { dates, jar } = opts;
  const link = jar.link;
  // Every photo the dates point at, as one string: the sync below runs when this changes.
  const wanted = useMemo(() => dates.flatMap((d) => (d.photos ?? []).map((p) => p.id)), [dates]);
  const wantedKey = wanted.join(",");
  const live = useRef({ wanted, link });
  useEffect(() => {
    live.current = { wanted, link };
  });
  const running = useRef(false);
  const again = useRef(false);
  const asked = useRef(new Map<string, number>());

  /** Send what the other phone does not have, fetch what this one is missing. One run at a time. */
  const sync = useCallback(async () => {
    if (running.current) {
      again.current = true;
      return;
    }
    running.current = true;
    try {
      do {
        again.current = false;
        const { wanted: ids, link: l } = live.current;
        if (!l || ids.length === 0) break;
        const auth = { jarId: l.jarId, key: l.key };
        const have = new Map((await listPhotos()).map((m) => [m.id, m]));
        for (const id of ids) {
          if (live.current.link?.jarId !== l.jarId) break; // unlinked meanwhile
          const meta = have.get(id);
          const last = asked.current.get(id) ?? 0;
          if (Date.now() - last < ASK_AGAIN_MS) continue;
          try {
            if (meta && !meta.sent) {
              const full = await getFull(id);
              if (!full) continue;
              const res = await post({ action: "put", ...auth, id, data: await toBase64(full) });
              // 404: the date's change has not reached the server yet. It will be tried again.
              if (res.ok) await markSent(id, true);
              else asked.current.set(id, Date.now());
            } else if (!meta) {
              const res = await post({ action: "get", ...auth, id });
              if (res.ok) {
                const full = await res.blob();
                await putPhoto(id, full, await thumbOf(full), true);
                refresh(id);
              } else asked.current.set(id, Date.now());
            }
          } catch {
            asked.current.set(id, Date.now()); // offline, or a picture that would not open
          }
        }
      } while (again.current);
    } finally {
      running.current = false;
    }
  }, []);

  // Whenever the list of photos or the link changes, and now and then while there may be something still on its way.
  const linkedTo = link ? `${link.jarId}:${link.version}` : "";
  useEffect(() => {
    if (!linkedTo || !wantedKey) return;
    // Something changed (a photo was added, or the server caught up): whatever was waiting is worth asking about again.
    asked.current.clear();
    void sync();
    const tick = () => document.visibilityState === "visible" && void sync();
    const id = setInterval(tick, RETRY_MS);
    window.addEventListener("online", tick);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      window.removeEventListener("online", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [linkedTo, sync, wantedKey]);

  // Once per visit: pictures no date points at any more are cleared off this phone.
  // (Not when there are no dates at all: an empty list is more likely a hiccup than a clean slate.)
  const swept = useRef(false);
  useEffect(() => {
    if (swept.current || dates.length === 0) return;
    swept.current = true;
    const keep = new Set(wanted);
    listPhotos()
      .then((all) => deletePhotos(all.filter((m) => !keep.has(m.id) && Date.now() - m.at > 86_400_000).map((m) => m.id)))
      .catch(() => {});
  }, [dates.length, wanted]);

  const { mutate } = jar;

  const add = useCallback<Photos["add"]>(
    async (date, files) => {
      const room = Math.max(0, MAX_PHOTOS - (date.photos?.length ?? 0));
      const take = files.slice(0, room);
      const result: AddResult = { added: 0, over: files.length - take.length, unread: 0 };
      if (take.length > 0) keepSafe();
      // One at a time: a dozen camera files at once is more than a phone's memory likes.
      for (const file of take) {
        try {
          const ready = await prepare(file);
          const id = newId();
          await putPhoto(id, ready.full, ready.thumb, false);
          refresh(id);
          mutate({ t: "photo.add", dateId: date.id, photo: { id, w: ready.w, h: ready.h, at: new Date().toISOString() } });
          result.added++;
        } catch {
          result.unread++;
        }
      }
      return result;
    },
    [mutate],
  );

  const remove = useCallback<Photos["remove"]>((dateId, photoId) => mutate({ t: "photo.remove", dateId, photoId }), [mutate]);

  const putBack = useCallback<Photos["putBack"]>(
    (dateId, photo) => {
      // The server let go of it when it was removed, so it has to be sent again.
      void markSent(photo.id, false).catch(() => {});
      asked.current.delete(photo.id);
      mutate({ t: "photo.add", dateId, photo });
    },
    [mutate],
  );

  return useMemo(() => ({ add, remove, putBack }), [add, putBack, remove]);
}
