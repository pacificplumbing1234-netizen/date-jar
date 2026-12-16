"use client";

import { CalendarPlus, Clock, ExternalLink, Hourglass, Info, Map as MapIcon, MapPin, Tag, TrainFront, Utensils, Wallet } from "lucide-react";
import { useState } from "react";
import {
  listingLabel,
  capitalize,
  checkedText,
  costText,
  durationText,
  openText,
  pairGapText,
  pairOpenText,
  priceKind,
  priceText,
  SETTING_LABEL,
  unconfirmedText,
  whenText,
  whereText,
} from "@/lib/format";
import { downloadIcs, mapsUrl } from "@/lib/picker/links";
import type { Scored } from "@/lib/picker/types";
import { AddStopButton, StopActions, StopList, type Adding } from "./SecondStop";
import { groupVars, KindChip } from "./KindChip";
import { SaveHeart } from "./SaveHeart";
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
 * What the card leaves out: how long to plan on, the setting and the feel, the
 * ways out to maps, the listing and the calendar, everything that was not
 * confirmed (price included), and the cost breakdown. The card itself already
 * says what, where, when and roughly how much, so the sheet does not repeat it.
 * Opened from the What's on list there is no card behind it, so `full` puts
 * those card facts at the top.
 */
export function DetailSheet({
  c,
  add,
  today,
  open,
  onOpenChange,
  onLock,
  onNever,
  full,
  askName,
  saved,
  onSave,
  transit,
}: {
  c: Scored | null;
  /** what can be added to this idea, and what has been */
  add: Adding;
  /** for the "checked on" line, which names the year only when it is not this one */
  today: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onLock: (c: Scored) => void;
  onNever: (c: Scored) => void;
  /** no card is on screen behind the sheet: lead with the kind, where, when and cost */
  full?: boolean;
  /** linked phones set to "we both say yes": locking in sends it to this person first */
  askName?: string | null;
  /** on the saved list */
  saved: boolean;
  onSave: (c: Scored) => void;
  /** the area's rail line, by name ("BART"), for a place that is easy by it */
  transit?: string | null;
}) {
  // The list of second stops opens in place, inside this sheet (a sheet on a sheet is one too many).
  const [listOpen, setListOpen] = useState(false);
  if (!c) return null;
  const pair = add.added;
  const cost = costText(c);
  const extras = c.cost.toll + c.cost.parking;
  // The same quiet line as the card, plus practical notes. No alarm colors: these are facts, not warnings.
  const cautions = [
    unconfirmedText(c),
    c.flags.booking && "Book or buy tickets ahead.",
    c.flags.sponsored && "The source marks this listing as sponsored.",
  ].filter((x): x is string => Boolean(x));
  const checked = checkedText(c, today);
  const hoursLine = openText(c, today);

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      style={groupVars(c.kind.group)}
      title={c.title}
      description={c.reason ? <span style={{ color: "var(--accent)" }}>{c.reason}</span> : undefined}
    >
      {full && (
        <div className="facts sheet-lead">
          <p>
            <KindChip kind={c.kind} />
          </p>
          <p className="fact">
            <MapPin aria-hidden="true" />
            <span>{whereText(c)}</span>
          </p>
          <p className="fact">
            <Clock aria-hidden="true" />
            <span>{whenText(c, today)}</span>
          </p>
          {cost && (
            <p className="fact">
              <Wallet aria-hidden="true" />
              <span>{cost}</span>
            </p>
          )}
        </div>
      )}
      <div className="facts">
        <p className="fact">
          <Hourglass aria-hidden="true" />
          <span>Plan on {durationText(c.minutes + (pair?.addsMinutes ?? 0))}</span>
        </p>
        {hoursLine && (
          <p className="fact">
            <Clock aria-hidden="true" />
            <span>{hoursLine}</span>
          </p>
        )}
        {c.place?.address && (
          <p className="fact">
            <MapPin aria-hidden="true" />
            <span>{c.place.address}</span>
          </p>
        )}
        {c.flags.bart && c.place && transit && (
          <p className="fact">
            <TrainFront aria-hidden="true" />
            <span>Easy by {transit}</span>
          </p>
        )}
        {/* Off the card, kept here: the setting and the feel. */}
        <p className="fact">
          <Tag aria-hidden="true" />
          <span>{[SETTING_LABEL[c.setting], ...c.vibes.slice(0, 3)].join(", ")}</span>
        </p>
      </div>

      <div className="link-row mt-4" data-four="true">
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
          {listingLabel(c.type)}
        </a>
        <button type="button" className="link-btn" onClick={() => downloadIcs(c, pair)}>
          <CalendarPlus aria-hidden="true" />
          Calendar
        </button>
        <button type="button" className="link-btn link-save" aria-pressed={saved} onClick={() => onSave(c)}>
          <SaveHeart />
          {saved ? "Saved" : "Save"}
        </button>
      </div>

      {!pair && <AddStopButton add={add} onOpen={() => setListOpen((v) => !v)} />}

      {pair && (
        <>
          <h3 className="section-title">
            {pair.order === "after" ? "Then" : "First"}: {pair.name}
          </h3>
          <div className="facts" style={{ marginTop: 0 }}>
            <p className="fact">
              <Utensils aria-hidden="true" />
              <span>{[pair.cuisine, pair.where, pairGapText(pair)].filter(Boolean).join(" · ")}</span>
            </p>
            <p className="fact">
              <Clock aria-hidden="true" />
              <span>
                {[capitalize(pairOpenText(pair)), pair.hoursNote].filter(Boolean).join(". ")}
              </span>
            </p>
          </div>
          <div className="link-row mt-3">
            <a className="link-btn" href={mapsUrl(pair.mapsQuery)} target="_blank" rel="noopener noreferrer">
              <MapIcon aria-hidden="true" />
              Map
            </a>
            <a className="link-btn" href={pair.url} target="_blank" rel="noopener noreferrer">
              <ExternalLink aria-hidden="true" />
              Website
            </a>
          </div>
          <StopActions add={add} onAll={() => setListOpen((v) => !v)} />
        </>
      )}
      {listOpen && add.total > 0 && <StopList add={add} onPicked={() => setListOpen(false)} />}

      {cautions.length > 0 && (
        <div className="notes mt-4">
          {cautions.map((text) => (
            <p className="note" key={text}>
              <Info aria-hidden="true" />
              <span>{text}</span>
            </p>
          ))}
        </div>
      )}
      {checked && <p className="checked-line">{checked}</p>}

      <h3 className="section-title">Cost for two</h3>
      {c.cost.activity === null && !c.cost.food && extras === 0 && !pair ? (
        // Nothing is known: say so in a line, and guess nothing.
        <p className="field-help" style={{ marginTop: 0 }}>
          The listing gives no price.{c.url ? " Check it before you go." : ""}
        </p>
      ) : (
        <dl className="rows" style={{ marginTop: 0 }}>
          <div className="row">
            <dt>{activityLabel(c)}</dt>
            <dd>{c.cost.activity ? priceText(c.cost.activity, priceKind(c)) : "not listed"}</dd>
          </div>
          {c.cost.food && (
            <div className="row">
              <dt>Food and drinks</dt>
              <dd>{priceText(c.cost.food, "usual")}</dd>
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
          {pair && (
            <div className="row">
              <dt>{capitalize(pair.label.replace(/^an? /, ""))}</dt>
              <dd>{pair.costConfirmed ? priceText(pair.cost, "usual") : "not listed"}</dd>
            </div>
          )}
          {/* A total only when every part of it is known. */}
          {c.cost.activity && (!pair || pair.costConfirmed) && (
            <div className="row" data-total="true">
              <dt>Total</dt>
              <dd>{pair ? priceText([c.cost.total[0] + pair.cost[0], c.cost.total[1] + pair.cost[1]], "usual") : priceText(c.cost.total, priceKind(c))}</dd>
            </div>
          )}
        </dl>
      )}
      {c.costNote && <p className="field-help">{c.costNote}</p>}

      {(c.summary || c.tips || c.hoursNote || c.note) && (
        <>
          <h3 className="section-title">Good to know</h3>
          <div className="prose">
            {c.summary && <p>{c.summary}</p>}
            {c.tips && <p>{c.tips}</p>}
            {c.hoursNote && <p>{c.hoursNote}</p>}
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
          {askName ? `Send to ${askName}` : "Lock it in"}
        </button>
      </div>
    </Sheet>
  );
}
