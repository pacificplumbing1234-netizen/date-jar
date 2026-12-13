"use client";

import type { Ritual } from "@/lib/jar/doc";
import type { Jar } from "@/lib/jar/useJar";
import { JarNightSection } from "./JarNightSection";
import { PartnerSection } from "./PartnerSection";
import { ChevronDown, LocateFixed } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { inBox, said, shareUrl, type AreaChoice } from "@/lib/area";
import { currentPosition, geocodeAddress } from "@/lib/geocode-home";
import type { Settings } from "@/lib/picker/types";
import { APP_NAME, APP_TAGLINE } from "@/lib/site";
import { CUISINE_LABEL, type Area, type CuisineFamily } from "@/lib/schema";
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
  area,
  areas,
  onArea,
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
  /** the area this page is for */
  area: Area;
  /** every area on offer. The choice is only shown when there is more than one. */
  areas: AreaChoice[];
  onArea: (next: AreaChoice) => void;
}) {
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  // The two food lists are set once and then left alone, so each stays folded to a line until it is tapped.
  const [food, setFood] = useState<"foodLove" | "foodSkip" | null>(null);
  // Sending the app to someone: the area is picked first, so the link opens in their city.
  const [sendTo, setSendTo] = useState(area.id);
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => onChange({ ...settings, [key]: value });
  // A home saved while in another area is kept, and simply not used here.
  const homeHere = Boolean(settings.home && inBox(area, settings.home));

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
      const hit = await geocodeAddress(q, area);
      if (!hit) {
        toast("Could not find that address", { description: areas.length > 1 ? `Try adding the city. It has to be in ${said(area).name}.` : "Try adding the city." });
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

  async function sendLink() {
    const to = areas.find((a) => a.id === sendTo) ?? areas.find((a) => a.id === area.id);
    if (!to) return;
    const url = shareUrl(window.location.origin, to.id);
    const text = `${APP_NAME}, set for ${to.name}. ${APP_TAGLINE}`;
    try {
      if (navigator.share) await navigator.share({ title: APP_NAME, text, url });
      else {
        await navigator.clipboard.writeText(url);
        toast("Link copied", { description: `It opens in ${to.name}.` });
      }
    } catch {
      // the share sheet was closed: nothing to do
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
    if (!inBox(area, point)) {
      toast(`You are outside ${said(area).name} right now`, { description: "Type the address instead." });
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
      {areas.length > 1 && (
        <div className="field">
          <div className="field-label">Area</div>
          <ChipGroup
            label="Area"
            options={areas.map((a) => ({ value: a.id, label: a.name }))}
            value={area.id}
            onChange={(id) => {
              const next = areas.find((a) => a.id === id);
              if (next && next.id !== area.id) onArea(next);
            }}
          />
          <p className="field-help">{area.covers}.</p>
        </div>
      )}
      <div className="field">
        <div className="field-label">
          Home <em>{homeHere ? "set" : settings.home ? `set for another area, using ${area.start.label}` : `not set, using ${area.start.label}`}</em>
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
            <LocateFixed aria-hidden="true" />
            Use where I am now
          </button>
          {settings.home && (
            <button type="button" className="chip" onClick={() => set("home", null)}>
              Clear
            </button>
          )}
        </div>
        <p className="field-help">Only a map point is kept, and only on this phone.</p>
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
        <p className="field-help">Shown on your reroll buttons.</p>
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
      </div>

      {foodFamilies.length > 0 && (
        <div className="field">
          {(["foodLove", "foodSkip"] as const).map((list) => {
            const name = list === "foodLove" ? "Food we love" : "Food we skip";
            const n = settings[list].length;
            return (
              <div key={list}>
                <button type="button" className="fold-row" aria-expanded={food === list} onClick={() => setFood(food === list ? null : list)}>
                  <span className="field-label">
                    {name} <em>{n > 0 ? `${n} picked` : "none picked"}</em>
                  </span>
                  <ChevronDown aria-hidden="true" />
                </button>
                {food === list && <FamilyChips label={name} families={foodFamilies} chosen={settings[list]} onToggle={(f) => toggleFood(list, f)} />}
              </div>
            );
          })}
        </div>
      )}

      {area.rules === "bay" && (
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
        <p className="field-help">A trip over the bridge counts the toll and parking in its cost.</p>
      </div>
      )}

      <div className="field">
        <div className="field-label">Send {APP_NAME} to someone</div>
        {areas.length > 1 && <ChipGroup label="Their area" options={areas.map((a) => ({ value: a.id, label: a.name }))} value={sendTo} onChange={(id) => id && setSendTo(id)} />}
        <button type="button" className={`btn btn-quiet btn-small${areas.length > 1 ? " mt-2.5" : ""}`} onClick={() => void sendLink()}>
          Send the link
        </button>
        <p className="field-help">{areas.length > 1 ? "Pick their area first. The link opens there, and so does the app once it is on their home screen." : "The link opens the app as it is here."}</p>
      </div>

      <div className="mt-5 text-center">
        <Link className="text-btn inline-flex items-center" href={area.default ? "/about" : `/${area.id}/about`}>
          How it works, sources and credits
        </Link>
      </div>
    </Sheet>
  );
}
