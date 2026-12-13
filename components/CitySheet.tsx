"use client";

import { Check } from "lucide-react";
import { useState, type CSSProperties } from "react";
import { toast } from "sonner";
import type { AreaChoice } from "@/lib/area";
import { Sheet } from "./Sheet";

// The chosen city wears the paper color, as "this one" does everywhere.
const PAPER = { "--accent": "var(--color-paper)" } as CSSProperties;

/**
 * The city the ideas come from, opened from "Around <city>" on the home screen (Blake,
 * 2026-12-13: tap the city, change it there, and ask for one that is not in yet). Picking a
 * city goes straight to its page, so the jar, What's on and drive times all follow at once.
 */
export function CitySheet({
  open,
  onOpenChange,
  current,
  areas,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  current: string;
  areas: AreaChoice[];
  onPick: (next: AreaChoice) => void;
}) {
  const [city, setCity] = useState("");
  const [busy, setBusy] = useState(false);

  async function ask() {
    const wanted = city.trim();
    if (!wanted || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/city", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ city: wanted }) });
      if (res.ok) {
        setCity("");
        toast(`Asked for ${wanted}`, { description: "Thank you. It goes on the list of cities to add." });
      } else if (res.status === 429) {
        toast("That is plenty for now", { description: "Try again in an hour." });
      } else if (res.status === 400) {
        toast("Type the name of a city");
      } else {
        toast("Could not send that", { description: "Try again later." });
      }
    } catch {
      toast("Could not send that", { description: "Check the connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Your city" description="Ideas, What's on and drive times all come from the city you pick.">
      <div className="stop-list city-list">
        <ul>
          {areas.map((a) => {
            const chosen = a.id === current;
            return (
              <li key={a.id}>
                <button type="button" className="stop-row" style={PAPER} aria-pressed={chosen} onClick={() => (chosen ? onOpenChange(false) : onPick(a))}>
                  <span className="stop-mark" aria-hidden="true">
                    {chosen && <Check />}
                  </span>
                  <span className="stop-row-text">
                    <strong>{a.name}</strong>
                    <span>{a.covers}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="field">
        <div className="field-label">Not here yet</div>
        <form
          className="input-row"
          onSubmit={(e) => {
            e.preventDefault();
            void ask();
          }}
        >
          <input
            className="input"
            type="text"
            autoComplete="address-level2"
            enterKeyHint="send"
            maxLength={60}
            placeholder="Your city"
            aria-label="A city to ask for"
            value={city}
            onChange={(e) => setCity(e.target.value)}
          />
          <button type="submit" className="btn btn-primary btn-small" disabled={busy || !city.trim()}>
            Ask
          </button>
        </form>
        <p className="field-help">Only the name of the city is sent.</p>
      </div>
    </Sheet>
  );
}
