"use client";

import { CalendarPlus, ExternalLink, Hourglass, Info, Lock, Map as MapIcon, TrainFront } from "lucide-react";
import { durationText, rangeText } from "@/lib/format";
import { downloadIcs, mapsUrl } from "@/lib/picker/links";
import type { Scored } from "@/lib/picker/types";
import { groupVars } from "./KindChip";
import { Sheet } from "./Sheet";

const money = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(2)}`;

function activityLabel(c: Scored): string {
  if (c.kind.group === "home") return "Supplies";
  if (c.kind.id === "cooking-class") return "The class";
  if (c.kind.group === "food") return "Food and drinks";
  if (c.kind.id === "ferry-ride" || c.kind.id === "bart-explore") return "Fares";
  return c.cost.activity && c.cost.activity[1] === 0 ? "Getting in" : "Tickets or entry";
}

/**
 * What the card leaves out: how long to plan on, the ways out to maps, the
 * listing and the calendar, and the cost breakdown. The card itself already
 * says what, where, when and roughly how much, so the sheet does not repeat it.
 */
export function DetailSheet({
  c,
  open,
  onOpenChange,
  onLock,
  onNever,
}: {
  c: Scored | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onLock: (c: Scored) => void;
  onNever: (c: Scored) => void;
}) {
  if (!c) return null;
  const cautions = [
    c.flags.unconfirmed && "This usually happens on this schedule, but nothing has confirmed this date yet. Check the listing before you go.",
    c.flags.timeUnknown && "The listing gives no start time. Check it before you go.",
    c.flags.booking && "Book or buy tickets ahead.",
    c.place?.approximate && "The location is approximate. The listing has the address.",
    c.cost.activity === null && "We could not confirm the price. The estimate below uses what this kind of date usually costs.",
  ].filter((x): x is string => Boolean(x));

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      style={groupVars(c.kind.group)}
      title={c.title}
      description={<span style={{ color: "var(--accent)" }}>{c.reason}</span>}
    >
      <div className="facts">
        <p className="fact">
          <Hourglass aria-hidden="true" />
          <span>Plan on {durationText(c.minutes)}</span>
        </p>
        {c.flags.bart && c.place && (
          <p className="fact">
            <TrainFront aria-hidden="true" />
            <span>Easy by BART</span>
          </p>
        )}
      </div>

      <div className="link-row mt-4">
        <a
          className="link-btn"
          href={c.mapsQuery ? mapsUrl(c.mapsQuery) : undefined}
          aria-disabled={!c.mapsQuery}
          target="_blank"
          rel="noopener noreferrer"
        >
          <MapIcon aria-hidden="true" />
          Map
        </a>
        <a className="link-btn" href={c.url ?? undefined} aria-disabled={!c.url} target="_blank" rel="noopener noreferrer">
          <ExternalLink aria-hidden="true" />
          Listing
        </a>
        <button type="button" className="link-btn" onClick={() => downloadIcs(c)}>
          <CalendarPlus aria-hidden="true" />
          Calendar
        </button>
      </div>

      {cautions.length > 0 && (
        <div className="notes mt-4">
          {cautions.map((text) => (
            <p className="note" data-tone="warn" key={text}>
              <Info aria-hidden="true" />
              <span>{text}</span>
            </p>
          ))}
        </div>
      )}

      <h3 className="section-title">Cost for two, roughly</h3>
      <dl className="rows" style={{ marginTop: 0 }}>
        <div className="row">
          <dt>{activityLabel(c)}</dt>
          <dd>{c.cost.activity ? rangeText(c.cost.activity) : `usually ${rangeText(c.cost.assumed).toLowerCase()}`}</dd>
        </div>
        {c.cost.food && (
          <div className="row">
            <dt>Food and drinks</dt>
            <dd>{rangeText(c.cost.food)}</dd>
          </div>
        )}
        {c.cost.toll > 0 && (
          <div className="row">
            <dt>Bridge toll</dt>
            <dd>{money(c.cost.toll)}</dd>
          </div>
        )}
        {c.cost.parking > 0 && (
          <div className="row">
            <dt>Parking in the city</dt>
            <dd>about {money(c.cost.parking)}</dd>
          </div>
        )}
        <div className="row" data-total="true">
          <dt>Total</dt>
          <dd>{rangeText(c.cost.total)}</dd>
        </div>
      </dl>
      {c.costNote && <p className="field-help">{c.costNote}</p>}

      {(c.summary || c.tips || c.note) && (
        <>
          <h3 className="section-title">Good to know</h3>
          <div className="prose">
            {c.summary && <p>{c.summary}</p>}
            {c.tips && <p>{c.tips}</p>}
            {c.note && <p>{c.note}</p>}
          </div>
        </>
      )}

      <div className="mt-3 text-center">
        <button type="button" className="text-btn" onClick={() => onNever(c)}>
          {c.type === "template" ? "Never suggest this kind of date" : "Never show this again"}
        </button>
      </div>

      <div className="drawer-foot">
        <button type="button" className="btn btn-primary w-full" onClick={() => onLock(c)}>
          <Lock aria-hidden="true" />
          Lock it in
        </button>
      </div>
    </Sheet>
  );
}
