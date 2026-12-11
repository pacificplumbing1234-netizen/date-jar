"use client";

import { ChevronRight, Clock, Hourglass, Map as MapIcon, MapPin, Plus, Ticket, Wallet } from "lucide-react";
import type { CSSProperties } from "react";
import {
  cardCautionText,
  cardOpenText,
  costText,
  durationText,
  pairChip,
  pairGapText,
  pairHint,
  pairLine,
  pairOfferTitle,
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
  offer,
  paired,
  onPair,
  onAnother,
  onUnpair,
}: {
  c: Scored;
  today: string;
  /** the day the header strip already names, e.g. "Tonight" */
  dayLabel: string;
  enter: "draw" | "swap";
  leaving: boolean;
  onMore: () => void;
  /** the add-on on offer for this idea, if anything fits */
  offer: Pairing | null;
  /** true once the offer has been added */
  paired: boolean;
  onPair: () => void;
  /** only when there is more than one add-on to choose from */
  onAnother?: () => void;
  onUnpair: () => void;
}) {
  const when = whenLine(c, today, dayLabel);
  const caution = cardCautionText(c);
  // A place's summary is its cuisine, which the line under the title already says.
  const tip = c.tips ?? (c.type === "spot" || c.summary === c.reason ? null : c.summary);
  const p = paired ? offer : null;

  const mainStop = { key: "main", name: c.title, line: when ?? c.place?.label ?? null, group: c.kind.group };
  const addStop = p
    ? { key: "add", name: p.name, line: [p.cuisine, pairGapText(p), pairOpenText(p)].filter(Boolean).join(" · "), group: "food" as const }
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
    <span className="kind-chip" style={groupVars("food")}>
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
        {mapHref && (
          // Directions in one tap (both stops, in order, once there are two). A new tab, so the card is still here on the way back.
          <a className="card-map" href={mapHref} target="_blank" rel="noopener noreferrer">
            <MapIcon aria-hidden="true" />
            Map
          </a>
        )}
      </div>
      <h2 className="card-title" style={step(1)}>
        {p ? stackedTitle(c.title, p.name, p.order) : c.title}
      </h2>
      {!p && (c.cuisine || c.reason) && (
        <p className="card-reason" style={step(2)}>
          {c.cuisine && <span className="card-what">{c.cuisine}</span>}
          {c.reason && <span className="card-why">{c.reason}</span>}
        </p>
      )}
      {p && (
        <ol className="stops" style={step(2)}>
          {stops.map((s, i) => (
            <li className="stop" key={s.key} style={groupVars(s.group)}>
              <span className="stop-n" aria-hidden="true">
                {i + 1}
              </span>
              <div>
                <p className="stop-name">{s.name}</p>
                {s.line && <p className="stop-line">{s.line}</p>}
              </div>
            </li>
          ))}
        </ol>
      )}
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
        <p className="fact">
          <Wallet aria-hidden="true" />
          <span>{p ? stackedCostText(c, p) : costText(c)}</span>
        </p>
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
      {!p && offer && (
        <div className="pair-offer" style={{ ...groupVars("food"), ...step(5) }}>
          <button type="button" className="pair-add" onClick={onPair}>
            <span className="pair-plus" aria-hidden="true">
              <Plus />
            </span>
            <span className="pair-text">
              <strong>{pairOfferTitle(offer)}</strong>
              {pairLine(offer)}
            </span>
          </button>
          {onAnother && (
            <button type="button" className="pair-swap" onClick={onAnother} aria-label="Show another place to add">
              Another
            </button>
          )}
        </div>
      )}
      <div className="card-foot" style={step(6)}>
        <button type="button" className="more-btn" onClick={onMore}>
          Details
          <ChevronRight aria-hidden="true" />
        </button>
        {p && (
          <button type="button" className="pair-remove" onClick={onUnpair}>
            Remove {p.role === "pickup" ? "the pickup" : p.label.replace(/^an? /, "")}
          </button>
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
      <h3 className="mini-title">{paired && offer ? stackedTitle(c.title, offer.name, offer.order) : c.title}</h3>
      <p className="mini-line">{whereText(c)}</p>
      <p className="mini-line">{when ? `${when} · ${costText(c)}` : costText(c)}</p>
      {(c.cuisine || reason) && (
        <p className="mini-reason">
          {c.cuisine && <span className="mini-what">{c.cuisine}</span>}
          {reason && <span className="mini-why">{reason}</span>}
        </p>
      )}
      {offer && !paired && (
        <p className="mini-add" style={groupVars("food")}>
          {pairHint(offer)}
        </p>
      )}
    </button>
  );
}
