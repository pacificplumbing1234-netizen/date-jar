"use client";

import { Clock, Heart, Hourglass, Lock, MapPin, Plus, Send, Ticket, Wallet } from "lucide-react";
import type { CSSProperties } from "react";
import { costText, durationText, listingLabel, planStops, planTitle, stackedCostText } from "@/lib/format";
import type { DateEntry, Scored } from "@/lib/picker/types";
import { groupVars } from "./KindChip";
import type { Adding } from "./SecondStop";
import { Stops } from "./Stops";

const step = (i: number) => ({ "--i": i }) as CSSProperties;

/** Where each small heart drifts to as the seal closes: six, fanned over the top (px from the seal's middle). */
const HEARTS: [number, number][] = [
  [-54, -20],
  [-36, -48],
  [-12, -64],
  [14, -62],
  [38, -46],
  [54, -18],
];

/**
 * A date that is locked in gets a screen of its own, in place of the home
 * question. The question and its two buttons make no sense under a plan, so
 * they are gone: the day leads, the plan sits on a ticket with what the two
 * of you need for the night, and picking something else is one quiet line at
 * the foot. `enter` is "settle" at the moment of locking in, when the seal
 * closes and a few hearts go up, once.
 */
export function LockedIn({
  d,
  day,
  label,
  time,
  idea,
  add,
  enter,
  tellName,
  onTell,
  onStops,
  onAnother,
  onCancel,
}: {
  d: DateEntry;
  /** "Tonight", "Tomorrow", "Saturday" */
  day: string;
  /** "Locked in", or "Locked in by Sam" */
  label: string;
  /** only a time that is true: the listing's start, or a sunset arrive-by */
  time: string | null;
  /** the idea as the catalog has it today, for what the plan itself does not keep (its price, whether to book). Null when it cannot be built. */
  idea: Scored | null;
  /** the second stop: what could be added and the one it has. Null when nothing can be offered. */
  add: Adding | null;
  enter: "settle" | "fade" | null;
  /** who a text about the plan would go to, when this phone locked it in */
  tellName: string | null;
  onTell: () => void;
  onStops: () => void;
  /** back to the question, to pick a date for another day */
  onAnother: () => void;
  onCancel: () => void;
}) {
  const where = d.where ?? (d.group === "home" ? "At home" : null);
  // A price only when there is one, and for both stops only when both are known (lib/format.ts).
  const cost = idea ? (d.then ? (add?.added ? stackedCostText(idea, add.added) : null) : costText(idea)) : null;
  const facts = [
    !d.then && where ? { icon: <MapPin aria-hidden="true" />, text: where } : null,
    time ? { icon: <Clock aria-hidden="true" />, text: time } : null,
    d.minutes ? { icon: <Hourglass aria-hidden="true" />, text: `Plan on ${durationText(d.minutes)}` } : null,
    cost ? { icon: <Wallet aria-hidden="true" />, text: cost } : null,
    idea?.flags.booking ? { icon: <Ticket aria-hidden="true" />, text: "Book or buy tickets ahead" } : null,
  ].filter((f) => f !== null);

  return (
    <section className="locked" data-enter={enter ?? undefined} style={groupVars(d.group)} aria-labelledby="plan-headline">
      <div className="locked-seal" style={step(0)} aria-hidden="true">
        <Lock />
        {HEARTS.map(([x, y], n) => (
          <i key={n} style={{ "--x": `${x}px`, "--y": `${y}px`, "--n": n } as CSSProperties}>
            <Heart />
          </i>
        ))}
      </div>
      <p className="locked-label" style={step(1)}>
        {label}
      </p>
      <h1 id="plan-headline" className="locked-day" style={step(2)} aria-label={`${day}: ${planTitle(d)}`}>
        {day}
      </h1>

      <div className="locked-card" style={step(3)}>
        {d.then ? <Stops stops={planStops(d, where)} /> : <h2 className="locked-title">{d.title}</h2>}
        {facts.length > 0 && (
          <div className="facts">
            {facts.map((f) => (
              <p className="fact" key={f.text}>
                {f.icon}
                <span>{f.text}</span>
              </p>
            ))}
          </div>
        )}
        {d.mapsUrl && (
          <a className="btn btn-primary" href={d.mapsUrl} target="_blank" rel="noopener noreferrer">
            Directions
          </a>
        )}
        {!d.then && d.url && (
          // Never only directions: the date's own page is where tickets, prices and times are checked.
          // With two stops each stop carries its own link above.
          <a className="btn btn-quiet" href={d.url} target="_blank" rel="noopener noreferrer">
            {listingLabel(d.refType)}
          </a>
        )}
      </div>

      <div className="chips locked-chips" style={step(4)}>
        {tellName && (
          // A plan is news worth one text.
          <button type="button" className="chip" onClick={onTell}>
            <Send aria-hidden="true" />
            Text {tellName}
          </button>
        )}
        {add && add.total > 0 && (
          <button type="button" className="chip" onClick={onStops}>
            {!d.then && <Plus aria-hidden="true" />}
            {d.then ? "Change the second stop" : "Add a second stop"}
          </button>
        )}
      </div>

      <div className="locked-foot" style={step(5)}>
        <button type="button" className="text-btn" onClick={onAnother}>
          Plan another date
        </button>
        <button type="button" className="text-btn" onClick={onCancel}>
          Cancel this one
        </button>
      </div>
    </section>
  );
}
