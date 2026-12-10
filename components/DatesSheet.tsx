"use client";

import { dayLabel, formatClock, monthDay, weekdayName } from "@/lib/picker/time";
import type { DateEntry, Rating } from "@/lib/picker/types";
import { RATING_LABELS } from "@/lib/storage";
import { ChipGroup } from "./ChipGroup";
import { Sheet } from "./Sheet";

const RATINGS: Rating[] = ["again", "good", "nope"];

/** Planned and past dates. Ratings feed the picker: Again lifts a kind, Not for us sinks it. */
export function DatesSheet({
  open,
  onOpenChange,
  dates,
  today,
  onRate,
  onRemove,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dates: DateEntry[];
  today: string;
  onRate: (id: string, rating: Rating | undefined) => void;
  onRemove: (id: string) => void;
}) {
  const upcoming = dates.filter((d) => d.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  const past = dates.filter((d) => d.date < today).sort((a, b) => b.date.localeCompare(a.date));

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Our dates"
      description={dates.length === 0 ? "Nothing yet. Lock one in and it shows up here." : "Saved on this phone for now."}
    >
      {upcoming.length > 0 && (
        <>
          <h3 className="section-title">Coming up</h3>
          {upcoming.map((d) => (
            <div className="date-item" key={d.id}>
              <h4>{d.title}</h4>
              <p>
                {dayLabel(d.date, today)}
                {d.startMin !== null ? `, ${formatClock(d.startMin)}` : ""}
                {d.where ? ` · ${d.where}` : ""}
              </p>
              <div className="chips">
                {d.mapsUrl && (
                  <a className="chip" href={d.mapsUrl} target="_blank" rel="noopener noreferrer">
                    Map
                  </a>
                )}
                {d.url && (
                  <a className="chip" href={d.url} target="_blank" rel="noopener noreferrer">
                    Listing
                  </a>
                )}
                <button type="button" className="chip" onClick={() => onRemove(d.id)}>
                  Cancel it
                </button>
              </div>
            </div>
          ))}
        </>
      )}

      {past.length > 0 && (
        <>
          <h3 className="section-title">Done</h3>
          {past.map((d) => (
            <div className="date-item" key={d.id}>
              <h4>{d.title}</h4>
              <p>
                {weekdayName(d.date, true)}, {monthDay(d.date)}
                {d.where ? ` · ${d.where}` : ""}
              </p>
              <div className="mt-2.5">
                <ChipGroup
                  label={`How was ${d.title}?`}
                  clearable
                  value={d.rating ?? null}
                  onChange={(v) => onRate(d.id, v ?? undefined)}
                  options={RATINGS.map((r) => ({ value: r, label: RATING_LABELS[r] }))}
                />
              </div>
              <button type="button" className="text-btn" style={{ paddingLeft: 0 }} onClick={() => onRemove(d.id)}>
                We did not go, remove it
              </button>
            </div>
          ))}
        </>
      )}
    </Sheet>
  );
}
