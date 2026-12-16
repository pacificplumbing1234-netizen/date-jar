"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { VIBES } from "@/lib/schema";
import { capitalize } from "@/lib/format";
import { addDays } from "@/lib/picker/time";
import type { Filters, Settings, StackChoice } from "@/lib/picker/types";
import { ChipGroup } from "./ChipGroup";
import { Sheet } from "./Sheet";
import { Working } from "./Working";

/** Every filter is optional. Leaving the sheet as it is still gives a good answer. */
export function FilterSheet({
  open,
  onOpenChange,
  filters,
  onChange,
  onReset,
  settings,
  today,
  onSurprise,
  onThree,
  locating,
  startLabel,
  homeSet,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: Filters;
  onChange: (next: Filters) => void;
  onReset: () => void;
  settings: Settings;
  today: string;
  onSurprise: () => void;
  onThree: () => void;
  /** which of the two was tapped and is waiting for the phone to say where it is */
  locating: "surprise" | "three" | null;
  /** the public square that stands in for home in this area ("downtown Oakland") */
  startLabel: string;
  /** a home point is set, and it is in this area */
  homeSet: boolean;
}) {
  const set = <K extends keyof Filters>(key: K, value: Filters[K]) => onChange({ ...filters, [key]: value });
  // How many of the tucked-away choices are set to something other than the usual.
  const tucked = [filters.distance !== settings.distance, filters.setting !== "either", filters.timeAvailable !== "any", filters.startFrom !== "home"].filter(Boolean).length;
  const [more, setMore] = useState(tucked > 0);

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Plan a date">
      <div className="field">
        <div className="field-label">What kind of date</div>
        <ChipGroup<StackChoice>
          label="What kind of date"
          value={filters.stack}
          onChange={(v) => v && set("stack", v)}
          options={[
            { value: "one", label: "One thing" },
            { value: "food", label: "With food" },
            { value: "two", label: "Two things to do" },
          ]}
        />
        {filters.stack !== "one" && (
          <p className="field-help">
            {filters.stack === "food"
              ? "The idea comes with somewhere to eat or drink nearby, open at the right time. On the card you can swap it as often as you like, or drop it."
              : "The idea comes with a second thing to do nearby, timed to follow it or come before. On the card you can swap it as often as you like, or drop it."}
          </p>
        )}
      </div>

      <div className="field">
        <div className="field-label">When</div>
        <ChipGroup
          label="When"
          value={filters.when}
          onChange={(v) => v && onChange({ ...filters, when: v, date: v === "date" ? (filters.date ?? addDays(today, 2)) : filters.date })}
          options={[
            { value: "tonight", label: "Tonight" },
            { value: "tomorrow", label: "Tomorrow" },
            { value: "weekend", label: "This weekend" },
            { value: "date", label: "Pick a date" },
          ]}
        />
        {filters.when === "date" && (
          <input
            className="input mt-2.5"
            type="date"
            aria-label="Date"
            min={today}
            value={filters.date ?? ""}
            onChange={(e) => set("date", e.target.value || undefined)}
          />
        )}
      </div>

      <div className="field">
        <div className="field-label">
          Time of day <em>{filters.timeOfDay === "auto" ? (filters.when === "tonight" ? "this evening" : "any time") : ""}</em>
        </div>
        <ChipGroup
          label="Time of day"
          clearable
          value={filters.timeOfDay === "auto" ? null : filters.timeOfDay}
          onChange={(v) => set("timeOfDay", v ?? "auto")}
          options={[
            { value: "morning", label: "Morning" },
            { value: "afternoon", label: "Afternoon" },
            { value: "evening", label: "Evening" },
          ]}
        />
      </div>




      <div className="field">
        <div className="field-label">Vibe</div>
        <ChipGroup
          label="Vibe"
          value={filters.vibe}
          onChange={(v) => v && set("vibe", v)}
          options={[{ value: "any" as const, label: "Any" }, ...VIBES.map((v) => ({ value: v, label: capitalize(v) }))]}
        />
      </div>

      <div className="field">
        <div className="field-label">Budget for two</div>
        <ChipGroup
          label="Budget for two"
          value={filters.budget}
          onChange={(v) => v && set("budget", v)}
          options={[
            { value: "usual", label: "Our usual", hint: `about $${settings.budget}` },
            { value: "free", label: "Free" },
            { value: "40", label: "Under $40" },
            { value: "100", label: "Under $100" },
            { value: "splurge", label: "Splurge" },
          ]}
        />
      </div>


      {/* The four choices people reach for are above. These four are set less often, so they wait here; when one
          is set while this is shut, the row says so: nothing that shapes the answer is ever out of sight. */}
      <button type="button" className="more-row" aria-expanded={more} data-set={tucked > 0 || undefined} onClick={() => setMore(!more)}>
        <span>
          More
          {!more && <em>{tucked > 0 ? `${tucked} set` : "how far, inside or outside, time, start"}</em>}
        </span>
        <ChevronDown aria-hidden="true" />
      </button>
      {more && (
        <>
          <div className="field">
            <div className="field-label">How far</div>
            <ChipGroup
              label="How far"
              value={filters.distance}
              onChange={(v) => v && set("distance", v)}
              options={[
                { value: "close", label: "Close", hint: "about 15 min" },
                { value: "easy", label: "Easy", hint: "about 30 min" },
                { value: "adventure", label: "Adventure", hint: "about 60 min" },
              ]}
            />
          </div>

          <div className="field">
            <div className="field-label">
              Inside or outside <em>{filters.setting === "either" ? "weather decides" : ""}</em>
            </div>
            <ChipGroup
              label="Inside or outside"
              value={filters.setting}
              onChange={(v) => v && set("setting", v)}
              options={[
                { value: "either", label: "Either" },
                { value: "inside", label: "Inside" },
                { value: "outside", label: "Outside" },
              ]}
            />
          </div>

          <div className="field">
            <div className="field-label">Time we have</div>
            <ChipGroup
              label="Time we have"
              value={filters.timeAvailable}
              onChange={(v) => v && set("timeAvailable", v)}
              options={[
                { value: "any", label: "Any" },
                { value: "2h", label: "Up to 2 hours" },
                { value: "half", label: "Half day" },
                { value: "full", label: "Full day" },
              ]}
            />
          </div>

          <div className="field">
            <div className="field-label">Start from</div>
            <ChipGroup
              label="Start from"
              value={filters.startFrom}
              onChange={(v) => v && set("startFrom", v)}
              options={[
                { value: "home", label: "Home" },
                { value: "here", label: "Where we are now" },
              ]}
            />
            {filters.startFrom === "home" && !homeSet && (
              <p className="field-help">Home is not set yet, so distances start from {startLabel}. Set it in Settings.</p>
            )}
          </div>
        </>
      )}

      <div className="mt-3 text-center">
        <button type="button" className="text-btn" onClick={onReset}>
          Reset filters
        </button>
      </div>

      <div className="drawer-foot">
        <div className="btn-row">
          <button type="button" className="btn btn-quiet" onClick={onThree} aria-busy={locating === "three"} disabled={locating === "surprise"}>
            <Working on={locating === "three"}>Show me 3</Working>
          </button>
          <button type="button" className="btn btn-primary" onClick={onSurprise} aria-busy={locating === "surprise"} disabled={locating === "three"}>
            <Working on={locating === "surprise"}>Surprise us</Working>
          </button>
        </div>
      </div>
    </Sheet>
  );
}
