"use client";

import { LocateFixed } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { currentPosition, geocodeAddress } from "@/lib/geocode-home";
import type { Settings } from "@/lib/picker/types";
import { ChipGroup } from "./ChipGroup";
import { Sheet } from "./Sheet";

function MoneyInput({ label, value, onCommit }: { label: string; value: number; onCommit: (n: number) => void }) {
  const show = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));
  const [text, setText] = useState(show(value));
  return (
    <label>
      <span>{label}</span>
      <div className="money">
        <input
          className="input"
          inputMode="decimal"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            const n = Number(text);
            if (text.trim() !== "" && Number.isFinite(n) && n >= 0) onCommit(Math.round(n * 100) / 100);
            else setText(show(value));
          }}
        />
      </div>
    </label>
  );
}

/** Everything here stays on this phone until accounts arrive (milestone 6). */
export function SettingsSheet({
  open,
  onOpenChange,
  settings,
  onChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: Settings;
  onChange: (next: Settings) => void;
}) {
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => onChange({ ...settings, [key]: value });

  async function saveAddress() {
    const q = address.trim();
    if (!q || busy) return;
    setBusy(true);
    try {
      const hit = await geocodeAddress(q);
      if (!hit) {
        toast("Could not find that address", { description: "Try adding the city." });
        return;
      }
      set("home", hit.point);
      setAddress(""); // the address itself is never kept
      toast(`Start point saved, in ${hit.area}`);
    } catch {
      toast("The lookup did not work. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  async function saveCurrentLocation() {
    if (busy) return;
    setBusy(true);
    const point = await currentPosition();
    setBusy(false);
    if (!point) {
      toast("Could not get your location", { description: "Check that location is allowed for this site." });
      return;
    }
    set("home", point);
    toast("Start point saved from where you are now");
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Settings" description="Saved on this phone only.">
      <div className="field">
        <div className="field-label">
          Home <em>{settings.home ? "set" : "not set, using downtown Oakland"}</em>
        </div>
        <form
          className="input-row"
          onSubmit={(e) => {
            e.preventDefault();
            void saveAddress();
          }}
        >
          <input
            className="input"
            type="text"
            autoComplete="street-address"
            enterKeyHint="done"
            placeholder={settings.home ? "Type a new address to change it" : "Street address and city"}
            aria-label="Home address"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
          <button type="submit" className="btn btn-primary btn-small" disabled={busy || !address.trim()}>
            Save
          </button>
        </form>
        <div className="chips mt-2.5">
          <button type="button" className="chip" onClick={() => void saveCurrentLocation()} disabled={busy}>
            <LocateFixed aria-hidden="true" width={16} height={16} />
            Use where I am now
          </button>
          {settings.home && (
            <button type="button" className="chip" onClick={() => set("home", null)}>
              Clear
            </button>
          )}
        </div>
        <p className="field-help">
          The address is looked up once with OpenStreetMap and only the map point is kept, on this phone. Weather uses a
          point rounded to about 1 km.
        </p>
      </div>

      <div className="field">
        <div className="field-label">Our names</div>
        <div className="grid-2">
          {[0, 1].map((i) => (
            <input
              key={i}
              className="input"
              type="text"
              maxLength={20}
              placeholder={i === 0 ? "You" : "Partner"}
              aria-label={i === 0 ? "First name" : "Second name"}
              value={settings.names[i]}
              onChange={(e) => {
                const names: [string, string] = [...settings.names];
                names[i] = e.target.value;
                set("names", names);
              }}
            />
          ))}
        </div>
        <p className="field-help">Shown on the reroll buttons. One reroll each.</p>
      </div>

      <div className="field">
        <div className="field-label">Usual budget and distance</div>
        <div className="grid-2">
          <MoneyInput key={`b${settings.budget}`} label="Budget for two" value={settings.budget} onCommit={(n) => set("budget", n)} />
        </div>
        <div className="mt-2.5">
          <ChipGroup
            label="Usual distance"
            value={settings.distance}
            onChange={(v) => v && set("distance", v)}
            options={[
              { value: "close", label: "Close", hint: "15 min" },
              { value: "easy", label: "Easy", hint: "30 min" },
              { value: "adventure", label: "Adventure", hint: "60 min" },
            ]}
          />
        </div>
      </div>

      <div className="field">
        <div className="field-label">Crossing the bay</div>
        <button
          type="button"
          role="switch"
          className="toggle"
          aria-checked={settings.includeSf}
          onClick={() => set("includeSf", !settings.includeSf)}
        >
          Include San Francisco
          <i aria-hidden="true" />
        </button>
        <div className="grid-2 mt-2.5">
          <MoneyInput key={`t${settings.toll}`} label="Bridge toll" value={settings.toll} onCommit={(n) => set("toll", n)} />
          <MoneyInput key={`p${settings.parking}`} label="Parking in the city" value={settings.parking} onCommit={(n) => set("parking", n)} />
        </div>
        <p className="field-help">Added to the cost estimate whenever a trip crosses the bay.</p>
      </div>

      <div className="mt-5 text-center">
        <Link className="text-btn inline-flex items-center" href="/about">
          How it works, sources and credits
        </Link>
      </div>
    </Sheet>
  );
}
