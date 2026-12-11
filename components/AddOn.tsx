"use client";

import { Plus } from "lucide-react";
import type { CSSProperties } from "react";
import { pairLine, pairOfferTitle, pairOpenText } from "@/lib/format";
import type { AddSlot, Pairing } from "@/lib/picker/pair";
import { groupVars } from "./KindChip";

/** Everything the card or the sheet needs to offer an add-on, and to show one that was added. */
export interface Adding {
  /** what can be added, by what it is and when ("Dinner before", "Something after") */
  slots: AddSlot[];
  /** the slot on show */
  slotKey: string | null;
  /** the option on show in that slot */
  offer: Pairing | null;
  /** which one it is, counting from 1, and out of how many */
  index: number;
  total: number;
  /** the add-on, once it has been added */
  added: Pairing | null;
  onSlot: (key: string) => void;
  onPair: () => void;
  /** only when the slot has more than one option. It goes round as many times as you like. */
  onAnother?: () => void;
  onUnpair: () => void;
}

/**
 * "Add to this date?" Once an idea is on screen, this asks the next question:
 * food, or a second thing to do. The chips are the kinds of add-on that really
 * fit this idea (nearby, and open or on at the right time); the row under them
 * is one option, with Add and a way to see the next. There is no limit on
 * looking: unlike the idea itself, an add-on is a choice, not a draw.
 */
export function AddOn({ add, style }: { add: Adding; style?: CSSProperties }) {
  const { offer } = add;
  if (!offer || add.added) return null;
  return (
    <div className="addon" style={style}>
      <p className="addon-head">Add to this date?</p>
      {add.slots.length > 1 && (
        <div className="addon-slots" role="group" aria-label="What to add">
          {add.slots.map((slot) => (
            <button key={slot.key} type="button" className="chip chip-small" aria-pressed={slot.key === add.slotKey} onClick={() => add.onSlot(slot.key)}>
              {slot.label}
            </button>
          ))}
        </div>
      )}
      <div className="pair-offer" style={groupVars(offer.group)}>
        <button type="button" className="pair-add" onClick={add.onPair}>
          <span className="pair-plus" aria-hidden="true">
            <Plus />
          </span>
          <span className="pair-text">
            <strong>{pairOfferTitle(offer)}</strong>
            {pairLine(offer)}
            {offer.role !== "activity" && <em>{pairOpenText(offer)}</em>}
          </span>
        </button>
      </div>
      {add.onAnother && (
        <button type="button" className="addon-next" onClick={add.onAnother}>
          Show another <span>{add.index} of {add.total}</span>
        </button>
      )}
    </div>
  );
}
