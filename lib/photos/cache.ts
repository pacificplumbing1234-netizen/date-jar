"use client";

// What is on screen needs an address for each picture. This hands them out:
// it reads a photo's small copy from the phone's storage once, keeps the
// address while the app is open, and tells every tile that was waiting. The
// full picture is only read when the viewer asks for it. Browser only.
import { useEffect, useSyncExternalStore } from "react";
import { getFull, getThumb } from "./local";

/** loading: not looked for yet. have: on this phone. missing: not on this phone (yet). */
export type PhotoState = "loading" | "have" | "missing";

const thumbs = new Map<string, string>();
const fulls = new Map<string, string>();
const states = new Map<string, PhotoState>();
const looking = new Set<string>();
/** full pictures a tile on screen is showing: the viewer closing must not take these away */
const held = new Map<string, number>();
const listeners = new Set<() => void>();
let version = 0;

const tell = () => {
  version++;
  for (const fn of listeners) fn();
};
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const snapshot = () => version;

/** Look a photo up on this phone, once. */
function ensure(id: string): void {
  if (states.has(id) || looking.has(id)) return;
  looking.add(id);
  getThumb(id)
    .then((thumb) => {
      if (thumb) thumbs.set(id, URL.createObjectURL(thumb));
      states.set(id, thumb ? "have" : "missing");
    })
    .catch(() => states.set(id, "missing"))
    .finally(() => {
      looking.delete(id);
      tell();
    });
}

function ensureFull(id: string): void {
  const key = `full:${id}`;
  if (fulls.has(id) || looking.has(key)) return;
  looking.add(key);
  getFull(id)
    .then((full) => {
      if (full) fulls.set(id, URL.createObjectURL(full));
    })
    .catch(() => {})
    .finally(() => {
      looking.delete(key);
      tell();
    });
}

/** A photo was just added or just arrived: look again. */
export function refresh(id: string): void {
  const old = thumbs.get(id);
  if (old) URL.revokeObjectURL(old);
  thumbs.delete(id);
  states.delete(id);
  ensure(id);
}

/** The viewer closed: the full pictures it was holding can go. The small copies stay. */
export function releaseFulls(): void {
  for (const [id, url] of fulls) {
    if ((held.get(id) ?? 0) > 0) continue;
    URL.revokeObjectURL(url);
    fulls.delete(id);
  }
}

export const stateOf = (id: string): PhotoState => states.get(id) ?? "loading";

/** A photo's state and its small copy, for a tile. */
export function usePhoto(id: string): { state: PhotoState; thumb: string | null } {
  useSyncExternalStore(subscribe, snapshot, snapshot);
  useEffect(() => ensure(id), [id]);
  return { state: stateOf(id), thumb: thumbs.get(id) ?? null };
}

/** The picture itself, read only while `wanted` (the slide on screen and its neighbours). */
export function useFull(id: string, wanted: boolean, hold = false): string | null {
  useSyncExternalStore(subscribe, snapshot, snapshot);
  useEffect(() => {
    if (wanted) ensureFull(id);
  }, [id, wanted]);
  useEffect(() => {
    if (!hold) return;
    held.set(id, (held.get(id) ?? 0) + 1);
    return () => {
      held.set(id, (held.get(id) ?? 1) - 1);
    };
  }, [hold, id]);
  return fulls.get(id) ?? null;
}

/** Re-render when any photo's state changes (for counts and lists). */
export function usePhotoVersion(): number {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** The picture as a file, for the share sheet. */
export async function fileOf(id: string, name: string): Promise<File | null> {
  const full = await getFull(id).catch(() => null);
  return full ? new File([full], name, { type: "image/jpeg" }) : null;
}
