"use client";

import { useState } from "react";
import { flushSync } from "react-dom";
import { changeLook, chosenLook, type Look, type Shown } from "@/lib/look";
import { loadLook } from "@/lib/storage";
import { JarMark } from "./JarMark";

const CHOICES: { value: Look; label: string; shows: Shown[] }[] = [
  { value: "dark", label: "Dark", shows: ["dark"] },
  { value: "light", label: "Light", shows: ["light"] },
  { value: "auto", label: "Match phone", shows: ["dark", "light"] },
];

/**
 * How the app looks, at the top of Settings. Each choice is a small picture of it in its own
 * colors, whatever is showing now, and a tap changes the whole app behind the sheet at once, so
 * there is nothing to save and nothing to imagine.
 */
export function LookSection() {
  const [look, setLook] = useState<Look>(() => chosenLook(loadLook()));
  return (
    <fieldset className="field">
      <legend className="field-label">Look</legend>
      <div className="looks">
        {CHOICES.map((c) => (
          <label key={c.value} className="look">
            <input
              type="radio"
              name="look"
              className="sr-only"
              value={c.value}
              checked={look === c.value}
              onChange={() => changeLook(c.value, () => flushSync(() => setLook(c.value)))}
            />
            <span className="look-view" aria-hidden="true">
              {c.shows.map((s) => (
                <span key={s} className="look-page" data-look={s}>
                  <JarMark />
                  <i />
                  <b />
                </span>
              ))}
            </span>
            {c.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
