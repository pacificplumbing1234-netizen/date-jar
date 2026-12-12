"use client";

import { Check, Plus, RefreshCw, Shuffle } from "lucide-react";
import type { CSSProperties } from "react";
import { pairGapText, pairOpenText, pairPriceText } from "@/lib/format";
import type { AddSlot, Pairing } from "@/lib/picker/pair";
import { groupVars } from "./KindChip";
import { Sheet } from "./Sheet";

/**
 * Everything a card or a sheet needs to offer a second stop and to show the
 * one that was chosen. The first idea is a draw; the second stop is a choice,
 * so every option is on the table and there is no limit on changing it.
 */
export interface Adding {
  /** what can be added, grouped by what it is and when ("Dinner before", "Something after") */
  slots: AddSlot[];
  /** how many options there are in all */
  total: number;
  /** the second stop, once one is chosen */
  added: Pairing | null;
  onChoose: (slotKey: string, index: number) => void;
  /** a different one, picked for you. Only when there is another to pick. */
  onShuffle?: () => void;
  onRemove: () => void;
}

/** What a second stop is, in a line: "Provencal French · 6 min drive away · open until 3pm". */
function stopLine(p: Pairing): string {
  return [p.role === "activity" ? p.label : p.cuisine, pairGapText(p), pairOpenText(p)].filter(Boolean).join(" · ");
}

/**
 * On a card with one stop: the one question that comes next. It names the
 * kinds of thing that really fit this idea, and opens the full list.
 */
export function AddStopButton({ add, onOpen, style }: { add: Adding; onOpen: () => void; style?: CSSProperties }) {
  if (add.total === 0 || add.added) return null;
  return (
    <button type="button" className="stop-add" style={style} onClick={onOpen}>
      <span className="pair-plus" aria-hidden="true">
        <Plus />
      </span>
      <span className="pair-text">
        <strong>Add a second stop</strong>
        {add.slots.map((s) => s.label).join(" · ")}
      </span>
    </button>
  );
}

/**
 * Under a chosen second stop, the three things you can do with it, right
 * where it is: another one picked for you, the whole list, or none.
 */
export function StopActions({ add, onAll }: { add: Adding; onAll: () => void }) {
  if (!add.added) return null;
  return (
    <div className="stop-actions">
      {add.onShuffle && (
        <button type="button" className="stop-action" onClick={add.onShuffle}>
          {/* the same mark as a reroll: "a different one" looks the same wherever it is offered */}
          <RefreshCw aria-hidden="true" />
          Another
        </button>
      )}
      {add.total > 1 && (
        <button type="button" className="stop-action" onClick={onAll}>
          All {add.total}
        </button>
      )}
      <button type="button" className="stop-action" onClick={add.onRemove}>
        Remove
      </button>
    </div>
  );
}

/**
 * Every second stop that fits, in groups a person would ask for. A list, not
 * one-at-a-time: the options can be compared, and the one chosen is marked.
 * `onPicked` is called after a choice, so a sheet can close.
 */
export function StopList({ add, onPicked }: { add: Adding; onPicked?: () => void }) {
  const pick = (slotKey: string, index: number) => {
    add.onChoose(slotKey, index);
    onPicked?.();
  };
  return (
    <div className="stop-list">
      {add.onShuffle && (
        <button
          type="button"
          className="btn btn-quiet btn-small stop-shuffle"
          onClick={() => {
            add.onShuffle?.();
            onPicked?.();
          }}
        >
          <Shuffle aria-hidden="true" />
          Pick one for us
        </button>
      )}
      {add.slots.map((slot) => (
        <section key={slot.key} aria-label={slot.label}>
          <h3 className="section-title">{slot.label}</h3>
          <ul>
            {slot.options.map((p, i) => {
              const chosen = add.added?.id === p.id;
              const price = pairPriceText(p);
              return (
                <li key={p.id}>
                  <button type="button" className="stop-row" style={groupVars(p.group)} aria-pressed={chosen} onClick={() => pick(slot.key, i)}>
                    <span className="stop-mark" aria-hidden="true">
                      {chosen && <Check />}
                    </span>
                    <span className="stop-row-text">
                      <strong>{p.name}</strong>
                      <span>{stopLine(p)}</span>
                    </span>
                    {price && <span className="stop-price">{price}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {add.added && (
        <button
          type="button"
          className="text-btn stop-none"
          onClick={() => {
            add.onRemove();
            onPicked?.();
          }}
        >
          No second stop
        </button>
      )}
    </div>
  );
}

/** The list in its own sheet, for the card. (Inside the details sheet the list opens in place instead.) */
export function StopSheet({ open, onOpenChange, title, add }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; add: Adding }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="A second stop" description={`Close to ${title}, and open or on at the right time.`}>
      <StopList add={add} onPicked={() => onOpenChange(false)} />
    </Sheet>
  );
}
