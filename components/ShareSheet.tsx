"use client";

import { useState } from "react";
import { toast } from "sonner";
import { shareUrl, type AreaChoice } from "@/lib/area";
import { APP_NAME, APP_TAGLINE } from "@/lib/site";
import { CityRows } from "./CityRows";
import { Sheet } from "./Sheet";

/** The clipboard, and the older way where the clipboard is not allowed (an embedded browser, an old phone). */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    let done = false;
    try {
      done = document.execCommand("copy");
    } catch {
      done = false;
    }
    area.remove();
    return done;
  }
}

/**
 * Send Date Jar to someone (Blake, 2026-12-13: pick the city, then share it or copy the link for a
 * text or a social app). Only the city goes with the link; it opens there, with its own picture in
 * the message (app/[area]/opengraph-image.tsx).
 */
export function ShareSheet({
  open,
  onOpenChange,
  current,
  areas,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  current: string;
  areas: AreaChoice[];
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const to = areas.find((a) => a.id === (picked ?? current)) ?? areas[0];
  const url = to && typeof window !== "undefined" ? shareUrl(window.location.origin, to.id) : "";

  async function copy() {
    if (!to) return;
    if (await copyText(url)) toast("Link copied", { description: `It opens in ${to.name}.` });
    else toast("Could not copy the link", { description: url });
  }

  async function share() {
    if (!to) return;
    if (!navigator.share) return copy();
    try {
      await navigator.share({ title: APP_NAME, text: `${APP_NAME}, set for ${to.name}. ${APP_TAGLINE}`, url });
    } catch {
      // the phone's share sheet was closed: nothing to do
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) setPicked(null); // opens on this page's city next time
        onOpenChange(next);
      }}
      title={`Share ${APP_NAME}`}
      description="Pick their city. The link opens there, and nothing else of yours goes with it."
    >
      <CityRows areas={areas} chosen={to?.id ?? current} onPick={(a) => setPicked(a.id)} />
      {url && <p className="share-url">{url.replace(/^https?:\/\//, "")}</p>}
      <div className="drawer-foot">
        <div className="btn-row">
          <button type="button" className="btn btn-quiet" onClick={() => void copy()}>
            Copy link
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void share()}>
            Share
          </button>
        </div>
      </div>
    </Sheet>
  );
}
