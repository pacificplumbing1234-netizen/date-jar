"use client";

import type { Ritual } from "@/lib/jar/doc";
import { buildRitualIcs } from "@/lib/jar/feed";
import { ritualText } from "@/lib/jar/useJar";
import { formatClock } from "@/lib/picker/time";
import { ChipGroup } from "./ChipGroup";

// Monday first: jar night is usually a weeknight, with the weekend ahead of it.
const DAYS: { value: string; label: string }[] = [
  { value: "1", label: "Mon" },
  { value: "2", label: "Tue" },
  { value: "3", label: "Wed" },
  { value: "4", label: "Thu" },
  { value: "5", label: "Fri" },
  { value: "6", label: "Sat" },
  { value: "0", label: "Sun" },
];
const TIMES = [18 * 60, 19 * 60, 20 * 60, 21 * 60];
const USUAL_TIME = 20 * 60;

/** Jar night as a weekly entry in this phone's own calendar, with an alert at that time. */
function addToCalendar(ritual: Ritual): void {
  const url = URL.createObjectURL(new Blob([buildRitualIcs(ritual)], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "jar-night.ics";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Settings, "Jar night": the one evening a week the two of you pick the next
 * date. A named day and time, because that is what turns meaning to into a
 * plan, and shared, because a ritual only works when both know it exists.
 * It is the picking that gets a time. The date itself stays loose.
 *
 * Nothing here counts weeks or says one was missed.
 */
export function JarNightSection({
  ritual,
  onChange,
  partner,
}: {
  ritual: Ritual | null;
  onChange: (ritual: Ritual | null) => void;
  /** the other one's name, once the phones are linked */
  partner: string | null;
}) {
  return (
    <div className="field">
      <div className="field-label">
        Jar night <em>{ritual ? ritualText(ritual) : "not set"}</em>
      </div>
      {!ritual && <p className="field-help partner-lead">One evening a week when the two of you pick the next date. Tap a day to set it.</p>}
      <ChipGroup
        label="Which evening"
        clearable
        value={ritual ? String(ritual.day) : null}
        onChange={(v) => onChange(v === null ? null : { day: Number(v), minute: ritual?.minute ?? USUAL_TIME })}
        options={DAYS}
      />
      {ritual && (
        <>
          <div className="mt-2.5">
            <ChipGroup
              label="What time"
              value={String(ritual.minute)}
              onChange={(v) => v && onChange({ day: ritual.day, minute: Number(v) })}
              options={TIMES.map((m) => ({ value: String(m), label: formatClock(m) }))}
            />
          </div>
          <p className="field-help">
            {partner
              ? `Shared with ${partner}. It is in your shared calendar every week, and on the night the app says so.`
              : "On the night, the app says so. Nothing counts the weeks."}
          </p>
          {!partner && (
            <button type="button" className="text-btn" style={{ paddingLeft: 0 }} onClick={() => addToCalendar(ritual)}>
              Add it to my calendar, every week
            </button>
          )}
        </>
      )}
    </div>
  );
}
