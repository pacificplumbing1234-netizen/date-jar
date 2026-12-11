"use client";

import { Sparkles } from "lucide-react";
import { planTitle } from "@/lib/format";
import { dayLabel, formatClock, monthDay, weekdayName } from "@/lib/picker/time";
import type { DateEntry, Rating } from "@/lib/picker/types";
import { RATING_LABELS } from "@/lib/storage";
import { ChipGroup } from "./ChipGroup";
import { JarMark } from "./JarMark";

const RATINGS: Rating[] = ["again", "good", "nope"];

/** Planned and past dates, one of the three tabs. Ratings feed the picker: Again lifts a kind, Not for us sinks it. */
export function DatesView({
  dates,
  today,
  onRate,
  onRemove,
  onSurprise,
}: {
  dates: DateEntry[];
  today: string;
  onRate: (id: string, rating: Rating | undefined) => void;
  onRemove: (id: string) => void;
  /** the empty state's one way forward: draw an idea */
  onSurprise: () => void;
}) {
  const upcoming = dates.filter((d) => d.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  const past = dates.filter((d) => d.date < today).sort((a, b) => b.date.localeCompare(a.date));

  return (
    <section className="page" aria-labelledby="dates-title">
      <h1 id="dates-title" className="page-title">
        Our dates
      </h1>
      {dates.length > 0 && <p className="page-sub">Saved on this phone for now.</p>}
      {dates.length === 0 && (
        <div className="dates-empty">
          <span className="dates-empty-mark">
            <JarMark />
          </span>
          <h2>No dates yet</h2>
          <p>Lock one in and it shows up here.</p>
          <button type="button" className="btn btn-primary" onClick={onSurprise}>
            <Sparkles aria-hidden="true" />
            Surprise us
          </button>
        </div>
      )}

      {upcoming.length > 0 && (
        <>
          <h2 className="section-title">Coming up</h2>
          {upcoming.map((d) => (
            <div className="date-item" key={d.id}>
              <h3>{planTitle(d)}</h3>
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
          <h2 className="section-title">Done</h2>
          {past.map((d) => (
            <div className="date-item" key={d.id}>
              <h3>{planTitle(d)}</h3>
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
    </section>
  );
}
