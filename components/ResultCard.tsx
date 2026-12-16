"use client";

import { ChevronRight, Clock, ExternalLink, Hourglass, Map as MapIcon, MapPin, Ticket, Wallet } from "lucide-react";
import { AddStopButton, StopActions, type Adding } from "./SecondStop";
import type { CSSProperties } from "react";
import {
  cardCautionText,
  cardOpenText,
  costText,
  durationText,
  listingLabel,
  pairChip,
  pairGapText,
  pairHint,
  pairOrderLine,
  pairOpenText,
  stackedCostText,
  stackedTitle,
  whenText,
  whereText,
} from "@/lib/format";
import { mapsRouteUrl, mapsUrl } from "@/lib/picker/links";
import type { Pairing } from "@/lib/picker/pair";
import type { Scored } from "@/lib/picker/types";
import { groupVars, KindChip } from "./KindChip";
import { SaveHeart } from "./SaveHeart";
import { Stops } from "./Stops";

const step = (i: number) => ({ "--i": i }) as CSSProperties;

/**
 * The time line. The day is left out when it would only repeat the header
 * strip ("Tonight" under a strip that says "Tonight"); a real clock time, a
 * sunset arrive-by, a part of the day or another day always shows. Opening
 * hours join it when they shape the plan ("Open until 9pm").
 */
function whenLine(c: Scored, today: string, dayLabel: string): string | null {
  const said = whenText(c, today);
  const when = said === dayLabel ? null : said;
  const open = cardOpenText(c, today);
  if (when && open) return `${when} · ${open.charAt(0).toLowerCase()}${open.slice(1)}`;
  return when ?? open;
}

/**
 * The one idea "Surprise us" drew. Remounted (by key) for each draw so its
 * entrance plays: the full reveal for a first draw, a light swap for a reroll.
 *
 * It holds only what the two of you need to say yes or no: what it is, where
 * and how far, a time when there is a real one, the cost, anything to do
 * first, and one line of our own. Setting and vibe tags, and a price nobody
 * confirmed, live in the details sheet.
 *
 * A date can stack: when something nearby goes well with the idea (dinner
 * after a sunset, food to pick up before a picnic), one quiet row offers it.
 * Added, the card becomes the two stops in the order they happen.
 */
export function BigCard({
  c,
  today,
  dayLabel,
  enter,
  leaving,
  onMore,
  add,
  onStops,
  saved,
  onSave,
}: {
  c: Scored;
  today: string;
  /** the day the header strip already names, e.g. "Tonight" */
  dayLabel: string;
  enter: "draw" | "swap";
  leaving: boolean;
  onMore: () => void;
  /** what can be added to this idea, and what has been */
  add: Adding;
  /** open the full list of second stops */
  onStops: () => void;
  /** on the two of us's saved list */
  saved: boolean;
  /** save it for later, or take it back off the list */
  onSave: () => void;
}) {
  const when = whenLine(c, today, dayLabel);
  const caution = cardCautionText(c);
  // A place's summary is its cuisine, which the line under the title already says.
  const tip = c.tips ?? (c.type === "spot" || c.summary === c.reason ? null : c.summary);
  const p = add.added;
  // A price only when there is one: a listing that gives none gets no cost line at all.
  const cost = p ? stackedCostText(c, p) : costText(c);

  const mainStop = { key: "main", name: c.title, line: when ?? c.place?.label ?? null, group: c.kind.group, url: c.url, urlLabel: listingLabel(c.type) };
  const addStop = p
    ? { key: "add", name: p.name, line: [p.cuisine, pairGapText(p), pairOpenText(p)].filter(Boolean).join(" · "), group: p.group, url: p.url, urlLabel: "Website" }
    : null;
  const stops = addStop ? (p?.order === "after" ? [mainStop, addStop] : [addStop, mainStop]) : [];
  const mapHref = p
    ? c.mapsQuery
      ? p.order === "after"
        ? mapsRouteUrl(c.mapsQuery, p.mapsQuery)
        : mapsRouteUrl(p.mapsQuery, c.mapsQuery)
      : mapsUrl(p.mapsQuery)
    : c.mapsQuery
      ? mapsUrl(c.mapsQuery)
      : null;
  const addChip = p && (
    <span className="kind-chip" style={groupVars(p.group)}>
      <i aria-hidden="true" />
      {pairChip(p)}
    </span>
  );

  return (
    <article
      className="card"
      style={groupVars(c.kind.group)}
      data-enter={enter}
      data-leaving={leaving}
      data-paired={Boolean(p)}
      aria-live="polite"
    >
      <div className="card-top" style={step(0)}>
        {p ? (
          <span className="chips">
            {p.order === "before" && addChip}
            {p.order === "before" && <span className="chips-then">then</span>}
            <KindChip kind={c.kind} />
            {p.order === "after" && <span className="chips-then">then</span>}
            {p.order === "after" && addChip}
          </span>
        ) : (
          <KindChip kind={c.kind} />
        )}
        <span className="card-tools">
          {/* Not tonight, but one day: it goes on the saved list and the jar leans toward it. */}
          <button type="button" className="card-save" aria-pressed={saved} aria-label={saved ? "Saved for later. Tap to take it off the list." : "Save for later"} onClick={onSave}>
            <SaveHeart />
          </button>
          {mapHref && (
            // Directions in one tap (both stops, in order, once there are two). A new tab, so the card is still here on the way back.
            <a className="card-map" href={mapHref} target="_blank" rel="noopener noreferrer">
              <MapIcon aria-hidden="true" />
              Map
            </a>
          )}
        </span>
      </div>
      {p ? (
        // Two stops are two names, each on its own line below: never one run-on title.
        <h2 className="sr-only">{stackedTitle(c.title, p.name, p.order)}</h2>
      ) : (
        <h2 className="card-title" style={step(1)}>
          {c.title}
        </h2>
      )}
      {!p && (c.cuisine || c.reason) && (
        <p className="card-reason" style={step(2)}>
          {c.cuisine && <span className="card-what">{c.cuisine}</span>}
          {c.reason && <span className="card-why">{c.reason}</span>}
        </p>
      )}
      {p && <Stops stops={stops} style={step(1)} />}
      {p && <StopActions add={add} onAll={onStops} />}
      <div className="facts" style={step(3)}>
        <p className="fact">
          <MapPin aria-hidden="true" />
          <span>{whereText(c)}</span>
        </p>
        {!p && when && (
          <p className="fact">
            <Clock aria-hidden="true" />
            <span>{when}</span>
          </p>
        )}
        {p && (
          <p className="fact">
            <Hourglass aria-hidden="true" />
            <span>Plan on {durationText(c.minutes + p.addsMinutes)}</span>
          </p>
        )}
        {cost && (
          <p className="fact">
            <Wallet aria-hidden="true" />
            <span>{cost}</span>
          </p>
        )}
        {c.flags.booking && (
          <p className="fact">
            <Ticket aria-hidden="true" />
            <span>Book or buy tickets ahead</span>
          </p>
        )}
        {caution && <p className="fact-note">{caution}</p>}
      </div>
      {!p && tip && (
        <p className="card-tip" style={step(4)}>
          {tip}
        </p>
      )}
      <AddStopButton add={add} onOpen={onStops} style={step(5)} />
      <div className="card-foot" style={step(6)}>
        <button type="button" className="more-btn" onClick={onMore}>
          Details
          <ChevronRight aria-hidden="true" />
        </button>
        {!p && c.url && (
          // The idea's own page, on the card itself. With two stops each stop carries its own link above.
          <a className="more-btn card-link" href={c.url} target="_blank" rel="noopener noreferrer">
            {listingLabel(c.type)}
            <ExternalLink aria-hidden="true" />
          </a>
        )}
      </div>
    </article>
  );
}

/** One of the three in "Show me 3". The whole card opens its sheet. `reason` overrides the idea's own (see listReasons). */
export function MiniCard({
  c,
  today,
  dayLabel,
  index,
  onOpen,
  reason = c.reason,
  offer = null,
  paired = false,
}: {
  c: Scored;
  today: string;
  dayLabel: string;
  index: number;
  onOpen: () => void;
  reason?: string | null;
  /** the add-on that goes with it, if any: hinted here, added from its sheet */
  offer?: Pairing | null;
  paired?: boolean;
}) {
  const when = whenLine(c, today, dayLabel);
  return (
    <button type="button" className="mini" style={{ ...groupVars(c.kind.group), ...step(index) }} onClick={onOpen}>
      <KindChip kind={c.kind} />
      <ChevronRight className="mini-chevron" aria-hidden="true" />
      <h3 className="mini-title">{c.title}</h3>
      <p className="mini-line">{whereText(c)}</p>
      {(when || costText(c)) && <p className="mini-line">{[when, costText(c)].filter(Boolean).join(" · ")}</p>}
      {(c.cuisine || reason) && (
        <p className="mini-reason">
          {c.cuisine && <span className="mini-what">{c.cuisine}</span>}
          {reason && <span className="mini-why">{reason}</span>}
        </p>
      )}
      {offer && (
        // Asked for as a pair, it says which stop comes with it; otherwise only that one could.
        <p className="mini-add" style={groupVars(paired ? offer.group : "food")}>
          {paired ? pairOrderLine(offer) : pairHint(offer)}
        </p>
      )}
    </button>
  );
}
