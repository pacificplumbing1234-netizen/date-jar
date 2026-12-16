"use client";

import { useState } from "react";
import { toast } from "sonner";
import type { AreaChoice } from "@/lib/area";
import { APP_NAME } from "@/lib/site";
import { CityRows } from "./CityRows";
import { Sheet } from "./Sheet";
import { Working } from "./Working";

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
  onShare,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  current: string;
  areas: AreaChoice[];
  onPick: (next: AreaChoice) => void;
  /** Close this sheet and open the share sheet (a sheet never opens on top of another). */
  onShare: () => void;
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
      <CityRows areas={areas} chosen={current} onPick={(a) => (a.id === current ? onOpenChange(false) : onPick(a))} />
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
          <button type="submit" className="btn btn-primary btn-small" aria-busy={busy} disabled={!busy && !city.trim()}>
            <Working on={busy}>Ask</Working>
          </button>
        </form>
        <p className="field-help">Only the name of the city is sent.</p>
      </div>
      <div className="mt-5 text-center">
        <button type="button" className="text-btn" onClick={onShare}>
          Send {APP_NAME} to someone
        </button>
      </div>
    </Sheet>
  );
}
