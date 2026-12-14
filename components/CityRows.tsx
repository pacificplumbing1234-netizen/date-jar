"use client";

import { Check } from "lucide-react";
import type { CSSProperties } from "react";
import type { AreaChoice } from "@/lib/area";

// The chosen city wears the paper color, as "this one" does everywhere.
const PAPER = { "--accent": "var(--color-paper)" } as CSSProperties;

/** Every open city as a row with what it covers, the chosen one marked. Used by the city sheet and the share sheet. */
export function CityRows({ areas, chosen, onPick }: { areas: AreaChoice[]; chosen: string; onPick: (area: AreaChoice) => void }) {
  return (
    <div className="stop-list city-list">
      <ul>
        {areas.map((a) => (
          <li key={a.id}>
            <button type="button" className="stop-row" style={PAPER} aria-pressed={a.id === chosen} onClick={() => onPick(a)}>
              <span className="stop-mark" aria-hidden="true">
                {a.id === chosen && <Check />}
              </span>
              <span className="stop-row-text">
                <strong>{a.name}</strong>
                <span>{a.covers}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
