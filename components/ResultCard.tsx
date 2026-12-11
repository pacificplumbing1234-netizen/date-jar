"use client";

import { ChevronRight, Clock, Map as MapIcon, MapPin, Wallet } from "lucide-react";
import type { CSSProperties } from "react";
import { capitalize, costText, SETTING_LABEL, unconfirmedText, whenText, whereText } from "@/lib/format";
import { mapsUrl } from "@/lib/picker/links";
import type { Scored } from "@/lib/picker/types";
import { groupVars, KindChip } from "./KindChip";

const step = (i: number) => ({ "--i": i }) as CSSProperties;

/**
 * The one idea "Surprise us" drew. Remounted (by key) for each draw so its
 * entrance plays: the full reveal for a first draw, a light swap for a reroll.
 */
export function BigCard({
  c,
  today,
  enter,
  leaving,
  onMore,
}: {
  c: Scored;
  today: string;
  enter: "draw" | "swap";
  leaving: boolean;
  onMore: () => void;
}) {
  const unconfirmed = unconfirmedText(c);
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
      {c.reason && (
        <p className="card-reason" style={step(2)}>
          {c.reason}
        </p>
      )}
      <div className="facts" style={step(3)}>
        <p className="fact">
          <MapPin aria-hidden="true" />
          <span>{whereText(c)}</span>
        </p>
        <p className="fact">
          <Clock aria-hidden="true" />
          <span>{whenText(c, today)}</span>
        </p>
        <p className="fact">
          <Wallet aria-hidden="true" />
          <span>{costText(c)}</span>
        </p>
        {unconfirmed && <p className="fact-note">{unconfirmed}</p>}
      </div>
      <div className="card-tags" style={step(4)}>
        <span className="tag">{SETTING_LABEL[c.setting]}</span>
        {c.vibes.slice(0, 3).map((v) => (
          <span className="tag" key={v}>
            {capitalize(v)}
          </span>
        ))}
        {c.flags.booking && <span className="tag">Book ahead</span>}
      </div>
      {(c.tips || (c.summary && c.summary !== c.reason)) && (
        <p className="card-tip" style={step(5)}>
          {c.tips ?? c.summary}
        </p>
      )}
      <button type="button" className="more-btn" style={step(6)} onClick={onMore}>
        Cost breakdown and details
        <ChevronRight aria-hidden="true" />
      </button>
    </article>
  );
}

/** One of the three in "Show me 3". The whole card opens its sheet. `reason` overrides the idea's own (see listReasons). */
export function MiniCard({
  c,
  today,
  index,
  onOpen,
  reason = c.reason,
}: {
  c: Scored;
  today: string;
  index: number;
  onOpen: () => void;
  reason?: string | null;
}) {
  return (
    <button type="button" className="mini" style={{ ...groupVars(c.kind.group), ...step(index) }} onClick={onOpen}>
      <KindChip kind={c.kind} />
      <ChevronRight className="mini-chevron" aria-hidden="true" />
      <h3 className="mini-title">{c.title}</h3>
      <p className="mini-line">{whereText(c)}</p>
      <p className="mini-line">
        {whenText(c, today)} · {costText(c)}
      </p>
      {reason && <p className="mini-reason">{reason}</p>}
    </button>
  );
}
