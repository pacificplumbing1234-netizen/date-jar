"use client";

import type { Ritual } from "@/lib/jar/doc";
import type { Jar } from "@/lib/jar/useJar";
import { JarNightSection } from "./JarNightSection";
import { PartnerSection } from "./PartnerSection";
import { LocateFixed } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { currentPosition, geocodeAddress } from "@/lib/geocode-home";
import type { Settings } from "@/lib/picker/types";
import { CUISINE_LABEL, type CuisineFamily } from "@/lib/schema";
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

/** Chips where any number can be on, for the kinds of food we love or skip. */
function FamilyChips({
  label,
  families,
  chosen,
  onToggle,
}: {
  label: string;
  families: CuisineFamily[];
  chosen: string[];
  onToggle: (family: CuisineFamily) => void;
}) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {families.map((f) => (
        <button key={f} type="button" className="chip" aria-pressed={chosen.includes(f)} onClick={() => onToggle(f)}>
          {CUISINE_LABEL[f]}
        </button>
      ))}
    </div>
  );
}

/** Everything here stays on this phone until accounts arrive (milestone 6). */
export function SettingsSheet({
  open,
  onOpenChange,
  settings,
  foodFamilies,
  onChange,
  jar,
  ritual,
  onRitual,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: Settings;
  /** the kinds of food the catalog has, so no chip leads nowhere */
  foodFamilies: CuisineFamily[];
  onChange: (next: Settings) => void;
  /** the link to the other phone, when this deployment can link at all */
  jar: Jar;
  /** jar night: the evening the two of you pick the next date, or null when none is set */
  ritual: Ritual | null;
  onRitual: (ritual: Ritual | null) => void;
}) {
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => onChange({ ...settings, [key]: value });

  /** Loving a kind of food un-skips it, and the other way round: it cannot be both. */
  const toggleFood = (list: "foodLove" | "foodSkip", family: CuisineFamily) => {
    const other = list === "foodLove" ? "foodSkip" : "foodLove";
    const on = settings[list].includes(family);
    onChange({
      ...settings,
      [list]: on ? settings[list].filter((f) => f !== family) : [...settings[list], family],
      [other]: settings[other].filter((f) => f !== family),
    });
  };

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
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Settings"
      description={jar.partner ? "Your dates, saved ideas, jar night and the never list are shared. Everything else stays on this phone." : "Saved on this phone only."}
    >
      {jar.available && <PartnerSection jar={jar} />}
      <JarNightSection ritual={ritual} onChange={onRitual} partner={jar.partner?.name ?? null} />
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
        <div className="field-label">When we usually go out</div>
        <ChipGroup
          label="The day a search starts on"
          value={settings.usualWhen}
          onChange={(v) => v && set("usualWhen", v)}
          options={[
            { value: "tonight", label: "Tonight" },
            { value: "tomorrow", label: "Tomorrow" },
            { value: "weekend", label: "The weekend" },
          ]}
        />
        {settings.usualWhen !== "tonight" && (
          <div className="mt-2.5">
            <ChipGroup
              label="Time of day"
              value={settings.usualTime}
              onChange={(v) => v && set("usualTime", v)}
              options={[
                { value: "auto", label: "Any time" },
                { value: "morning", label: "Morning" },
                { value: "afternoon", label: "Afternoon" },
                { value: "evening", label: "Evening" },
              ]}
            />
          </div>
        )}
        <p className="field-help">Where a new search starts. You can still change it each time.</p>
      </div>

      {foodFamilies.length > 0 && (
        <div className="field">
          <div className="field-label">
            Food we love <em>{settings.foodLove.length > 0 ? "comes up more" : "none picked"}</em>
          </div>
          <FamilyChips label="Food we love" families={foodFamilies} chosen={settings.foodLove} onToggle={(f) => toggleFood("foodLove", f)} />
          <div className="field-label mt-4">
            Food we skip <em>{settings.foodSkip.length > 0 ? "never comes up" : "none picked"}</em>
          </div>
          <FamilyChips label="Food we skip" families={foodFamilies} chosen={settings.foodSkip} onToggle={(f) => toggleFood("foodSkip", f)} />
          <p className="field-help">Only the kinds of food in the catalog are listed. Places whose food we do not know are not affected.</p>
        </div>
      )}

      <div className="field">
        <div className="field-label">Add-ons</div>
        <button
          type="button"
          role="switch"
          className="toggle"
          aria-checked={settings.pairings}
          onClick={() => set("pairings", !settings.pairings)}
        >
          Suggest something to go with a date
          <i aria-hidden="true" />
        </button>
        <p className="field-help">Dinner after a sunset, dessert after a meal, food to pick up for a picnic. Only when it is close and open.</p>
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
