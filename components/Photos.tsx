"use client";

import { Plus } from "lucide-react";
import { type ReactNode, useRef } from "react";
import { MAX_PHOTOS } from "@/lib/jar/doc";
import { planTitle } from "@/lib/format";
import { useFull, usePhoto } from "@/lib/photos/cache";
import { dayLabel, monthDay, weekdayName } from "@/lib/picker/time";
import type { DateEntry, PhotoRef } from "@/lib/picker/types";

/** "Sat, Dec 5", or "Sat, Dec 5, 2025" once it is not this year: a memory needs its year. */
export function photoDay(ymd: string, today: string): string {
  const day = `${weekdayName(ymd, true)}, ${monthDay(ymd)}`;
  return ymd.slice(0, 4) === today.slice(0, 4) ? day : `${day}, ${ymd.slice(0, 4)}`;
}

/**
 * The way in: the phone's own photo picker, which can take one picture or
 * many and offers the camera too. Nothing to allow first: the picker hands
 * over only what is chosen.
 */
export function AddPhotos({
  onFiles,
  onOpen,
  onCancel,
  className,
  label,
  disabled,
  children,
}: {
  onFiles: (files: File[]) => void;
  /** the picker is about to open */
  onOpen?: () => void;
  /** the picker was closed with nothing chosen */
  onCancel?: () => void;
  className: string;
  /** for screen readers, when the button is only an icon */
  label?: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        className={className}
        aria-label={label}
        disabled={disabled}
        onClick={() => {
          onOpen?.();
          input.current?.click();
        }}
      >
        {children}
      </button>
      <input
        ref={(el) => {
          input.current = el;
          // "cancel" is not a React event yet, so it is listened for directly.
          if (el && onCancel) el.oncancel = () => onCancel();
        }}
        type="file"
        accept="image/*"
        multiple
        hidden
        tabIndex={-1}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = ""; // so the same picture can be picked again after a remove
          if (files.length > 0) onFiles(files);
          else onCancel?.();
        }}
      />
    </>
  );
}

/** One photo, small. Square, cropped to fill: the viewer shows it whole. */
export function PhotoTile({ photo, label, onOpen, large = false }: { photo: PhotoRef; label: string; onOpen: () => void; /** shown big (a date's only photo): the small copy would look soft */ large?: boolean }) {
  const { state, thumb: small } = usePhoto(photo.id);
  const full = useFull(photo.id, large && state === "have", large);
  const thumb = large ? (full ?? small) : small;
  return (
    <button type="button" className="photo-tile" data-state={state} disabled={state !== "have"} aria-label={state === "have" ? label : "Photo on its way from the other phone"} onClick={onOpen}>
      {/* A picture kept on this phone, shown from memory: there is nothing for an image service to do. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {thumb && <img src={thumb} alt="" draggable={false} decoding="async" />}
    </button>
  );
}

/**
 * A date's photos in a row, with a last tile to add more. The row runs to the
 * screen's edge and scrolls sideways, so a dozen photos take no more room
 * than three.
 */
export function PhotoStrip({
  date,
  today,
  busy,
  onOpen,
  onAdd,
}: {
  date: DateEntry;
  today: string;
  /** photos are being added to this date right now */
  busy: boolean;
  onOpen: (photoId: string) => void;
  onAdd: (files: File[]) => void;
}) {
  const photos = date.photos ?? [];
  const title = planTitle(date);
  return (
    <div className="photo-strip" role="group" aria-label={`Photos from ${title}`}>
      {photos.map((p, i) => (
        <PhotoTile key={p.id} photo={p} label={`Photo ${i + 1} of ${photos.length}, ${title}, ${dayLabel(date.date, today)}`} onOpen={() => onOpen(p.id)} />
      ))}
      {photos.length < MAX_PHOTOS && (
        <AddPhotos className="photo-tile photo-add" label={`Add photos to ${title}`} disabled={busy} onFiles={onAdd}>
          <Plus aria-hidden="true" data-busy={busy || undefined} />
        </AddPhotos>
      )}
    </div>
  );
}

/**
 * Every photo together, newest date first, each date's set under its name and
 * day so a picture never loses what it was a picture of.
 */
export function PhotoWall({
  dates,
  today,
  onOpen,
  foot,
}: {
  /** dates that have photos, newest first */
  dates: DateEntry[];
  today: string;
  onOpen: (photoId: string) => void;
  /** who can see these, in a line */
  foot: string;
}) {
  return (
    <>
      {dates.map((d) => {
        const title = planTitle(d);
        const photos = d.photos ?? [];
        return (
          <section className="wall-group" key={d.id} aria-label={`${title}, ${photoDay(d.date, today)}`}>
            <h2 className="wall-head">
              <span>{title}</span>
              <small>{photoDay(d.date, today)}</small>
            </h2>
            <div className="wall-grid" data-count={Math.min(photos.length, 3)}>
              {photos.map((p, i) => (
                <PhotoTile key={p.id} photo={p} large={photos.length === 1} label={`Photo ${i + 1} of ${photos.length}, ${title}`} onOpen={() => onOpen(p.id)} />
              ))}
            </div>
          </section>
        );
      })}
      <p className="page-foot">{foot}</p>
    </>
  );
}
