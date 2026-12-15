"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Share, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { planTitle } from "@/lib/format";
import { fileOf, releaseFulls, useFull, usePhoto } from "@/lib/photos/cache";
import type { DateEntry, PhotoRef } from "@/lib/picker/types";
import { photoDay } from "./Photos";

export interface ViewerItem {
  photo: PhotoRef;
  date: DateEntry;
}

function Slide({ item, near, label, onTap }: { item: ViewerItem; near: boolean; label: string; onTap: () => void }) {
  const { thumb } = usePhoto(item.photo.id);
  const full = useFull(item.photo.id, near);
  // The small copy holds the place until the full picture is read, so a swipe never lands on nothing.
  const src = near ? (full ?? thumb) : thumb;
  return (
    <div className="viewer-slide" onClick={onTap}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src && <img src={src} alt={label} draggable={false} />}
    </div>
  );
}

/** Everything inside the viewer. Mounted afresh each time it opens, so it always starts on the photo that was tapped. */
function Body({ items, startId, today, onRemove }: { items: ViewerItem[]; startId: string | null; today: string; onRemove: (item: ViewerItem) => void }) {
  const startAt = Math.max(0, items.findIndex((x) => x.photo.id === startId));
  const [at, setAt] = useState(startAt);
  const [bare, setBare] = useState(false);
  const track = useRef<HTMLDivElement | null>(null);
  const frame = useRef(0);
  const index = Math.min(at, Math.max(0, items.length - 1));
  const item = items[index] as ViewerItem | undefined;

  // The share sheet can take a picture on a phone; a desktop browser often cannot.
  const canShare = useMemo(() => {
    try {
      return Boolean(navigator.canShare?.({ files: [new File([""], "photo.jpg", { type: "image/jpeg" })] }));
    } catch {
      return false;
    }
  }, []);

  const place = useCallback((el: HTMLDivElement | null) => {
    track.current = el;
    if (el) el.scrollLeft = startAt * el.clientWidth;
    // Once, when the viewer opens: after that the finger decides where it is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Closing lets go of the full pictures it read. The small copies stay.
  useEffect(() => () => releaseFulls(), []);

  const go = (to: number) => {
    const el = track.current;
    if (el) el.scrollTo({ left: Math.max(0, Math.min(items.length - 1, to)) * el.clientWidth, behavior: "smooth" });
  };

  const share = async () => {
    if (!item) return;
    const file = await fileOf(item.photo.id, "date-night.jpg");
    if (!file) return;
    try {
      await navigator.share({ files: [file] });
    } catch {
      // the share sheet was closed
    }
  };

  return (
    <div
      className="viewer-in"
      data-bare={bare || undefined}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") go(index + 1);
        if (e.key === "ArrowLeft") go(index - 1);
      }}
    >
      <div className="viewer-top">
        <span className="viewer-count" aria-live="polite">
          {items.length > 1 ? `${index + 1} of ${items.length}` : ""}
        </span>
        <Dialog.Close className="icon-btn viewer-close" aria-label="Close">
          <X aria-hidden="true" />
        </Dialog.Close>
      </div>
      <div
        className="viewer-track"
        ref={place}
        onScroll={(e) => {
          const el = e.currentTarget;
          cancelAnimationFrame(frame.current);
          frame.current = requestAnimationFrame(() => el.clientWidth > 0 && setAt(Math.round(el.scrollLeft / el.clientWidth)));
        }}
      >
        {items.map((it, k) => (
          <Slide key={it.photo.id} item={it} near={Math.abs(k - index) <= 1} label={`Photo from ${planTitle(it.date)}`} onTap={() => setBare((b) => !b)} />
        ))}
      </div>
      {item && (
        <div className="viewer-foot">
          <div className="viewer-words">
            <p className="viewer-title">{planTitle(item.date)}</p>
            <p className="viewer-sub">{[photoDay(item.date.date, today), item.date.where].filter(Boolean).join(" · ")}</p>
            {item.date.note && <p className="viewer-note">{item.date.note}</p>}
          </div>
          <div className="viewer-actions">
            {canShare && (
              <button type="button" className="icon-btn" aria-label="Share or save this photo" onClick={() => void share()}>
                <Share aria-hidden="true" />
              </button>
            )}
            <button type="button" className="icon-btn" aria-label="Remove this photo" onClick={() => onRemove(item)}>
              <Trash2 aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * One photo at a time, full screen. Swipe sideways for the next (the page's
 * own scrolling does the work, so it follows the finger and can be caught
 * mid-swipe); tap the picture to see it with nothing over it. Under it: which
 * date it was, the day, and the line written about it.
 */
export function PhotoViewer({
  items,
  startId,
  today,
  onClose,
  onRemove,
}: {
  items: ViewerItem[];
  /** the photo to open on, or null when the viewer is closed */
  startId: string | null;
  today: string;
  onClose: () => void;
  onRemove: (item: ViewerItem) => void;
}) {
  const open = startId !== null && items.length > 0;
  // While it fades out there is nothing "open" to show, so the last set is kept on screen until it is gone.
  const key = `${startId}|${items.map((x) => x.photo.id).join(",")}`;
  const [kept, setKept] = useState<{ key: string; items: ViewerItem[]; startId: string | null }>({ key: "", items: [], startId: null });
  if (open && kept.key !== key) setKept({ key, items, startId });

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="viewer-backdrop" data-look="dark" />
        <Dialog.Popup className="viewer" data-look="dark">
          <Dialog.Title className="sr-only">Photos</Dialog.Title>
          <Body items={open ? items : kept.items} startId={open ? startId : kept.startId} today={today} onRemove={onRemove} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
