"use client";

import { ChevronRight, Clock, Map as MapIcon, MapPin, Ticket, Wallet } from "lucide-react";
import type { CSSProperties } from "react";
import { cardCautionText, cardOpenText, costText, whenText, whereText } from "@/lib/format";
import { mapsUrl } from "@/lib/picker/links";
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
 */
export function BigCard({
  c,
  today,
  dayLabel,
  enter,
  leaving,
  onMore,
}: {
  c: Scored;
  today: string;
  /** the day the header strip already names, e.g. "Tonight" */
  dayLabel: string;
  enter: "draw" | "swap";
  leaving: boolean;
  onMore: () => void;
}) {
  const when = whenLine(c, today, dayLabel);
  const caution = cardCautionText(c);
  // A place's summary is its cuisine, which the line under the title already says.
  const tip = c.tips ?? (c.type === "spot" || c.summary === c.reason ? null : c.summary);
  return (
    <article className="card" style={groupVars(c.kind.group)} data-enter={enter} data-leaving={leaving} aria-live="polite">
      <div className="card-top" style={step(0)}>
        <KindChip kind={c.kind} />
        {c.mapsQuery && (
          // Directions in one tap. A new tab, so the card is still here on the way back.
          <a className="card-map" href={mapsUrl(c.mapsQuery)} target="_blank" rel="noopener noreferrer">
            <MapIcon aria-hidden="true" />
            Map
          </a>
        )}
      </div>
      <h2 className="card-title" style={step(1)}>
        {c.title}
      </h2>
      {(c.cuisine || c.reason) && (
        <p className="card-reason" style={step(2)}>
          {c.cuisine && <span className="card-what">{c.cuisine}</span>}
          {c.reason && <span className="card-why">{c.reason}</span>}
        </p>
      )}
      <div className="facts" style={step(3)}>
        <p className="fact">
          <MapPin aria-hidden="true" />
          <span>{whereText(c)}</span>
        </p>
        {when && (
          <p className="fact">
            <Clock aria-hidden="true" />
            <span>{when}</span>
          </p>
        )}
        <p className="fact">
          <Wallet aria-hidden="true" />
          <span>{costText(c)}</span>
        </p>
        {c.flags.booking && (
          <p className="fact">
            <Ticket aria-hidden="true" />
            <span>Book or buy tickets ahead</span>
          </p>
        )}
        {caution && <p className="fact-note">{caution}</p>}
      </div>
      {tip && (
        <p className="card-tip" style={step(4)}>
          {tip}
        </p>
      )}
      <button type="button" className="more-btn" style={step(5)} onClick={onMore}>
        Details
        <ChevronRight aria-hidden="true" />
      </button>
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
}: {
  c: Scored;
  today: string;
  dayLabel: string;
  index: number;
  onOpen: () => void;
  reason?: string | null;
}) {
  const when = whenLine(c, today, dayLabel);
  return (
    <button type="button" className="mini" style={{ ...groupVars(c.kind.group), ...step(index) }} onClick={onOpen}>
      <KindChip kind={c.kind} />
      <ChevronRight className="mini-chevron" aria-hidden="true" />
      <h3 className="mini-title">{c.title}</h3>
      <p className="mini-line">{whereText(c)}</p>
      <p className="mini-line">{when ? `${when} · ${costText(c)}` : costText(c)}</p>
      {(c.cuisine || reason) && (
        <p className="mini-reason">
          {c.cuisine && <span className="mini-what">{c.cuisine}</span>}
          {reason && <span className="mini-why">{reason}</span>}
        </p>
      )}
    </button>
  );
}
