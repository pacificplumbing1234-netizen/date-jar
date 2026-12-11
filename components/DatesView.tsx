"use client";

import { Check, Sparkles } from "lucide-react";
import { isPlan } from "@/lib/jar/doc";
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
  me,
  partner,
  onAnswer,
}: {
  dates: DateEntry[];
  today: string;
  onRate: (id: string, rating: Rating | undefined) => void;
  onRemove: (id: string) => void;
  /** the empty state's one way forward: draw an idea */
  onSurprise: () => void;
  /** this phone's member id when it is linked, else "" */
  me: string;
  /** the other one's name once the phones are linked, else null */
  partner: string | null;
  onAnswer: (d: DateEntry, yes: boolean) => void;
}) {
  const byDay = (a: DateEntry, b: DateEntry) => a.date.localeCompare(b.date);
  const mine = (d: DateEntry) => !d.by || d.by === me;
  const upcoming = dates.filter((d) => isPlan(d) && d.date >= today).sort(byDay);
  const past = dates.filter((d) => isPlan(d) && d.date < today).sort((a, b) => b.date.localeCompare(a.date));
  // Asked but not answered yet. Once its day has passed it is simply not shown.
  const forMe = dates.filter((d) => d.ask === "waiting" && !mine(d) && d.date >= today).sort(byDay);
  const fromMe = dates.filter((d) => d.ask && mine(d) && d.date >= today).sort(byDay);
  const who = partner ?? "your partner";
  const Who = who.charAt(0).toUpperCase() + who.slice(1);
  const line = (d: DateEntry) => `${dayLabel(d.date, today)}${d.startMin !== null ? `, ${formatClock(d.startMin)}` : ""}${d.where ? ` · ${d.where}` : ""}`;

  return (
    <section className="page" aria-labelledby="dates-title">
      <h1 id="dates-title" className="page-title">
        Our dates
      </h1>
      {(dates.length > 0 || partner) && <p className="page-sub">{partner ? `Shared with ${who}.` : "Saved on this phone for now."}</p>}

      {forMe.length > 0 && (
        <>
          <h2 className="section-title">Waiting for you</h2>
          {forMe.map((d) => (
            <div className="date-item" key={d.id}>
              <h3>{planTitle(d)}</h3>
              <p>{line(d)}</p>
              <div className="chips">
                <button type="button" className="chip chip-solid" onClick={() => onAnswer(d, true)}>
                  <Check aria-hidden="true" />
                  Yes, lock it in
                </button>
                <button type="button" className="chip" onClick={() => onAnswer(d, false)}>
                  Not this one
                </button>
                {d.url && (
                  <a className="chip" href={d.url} target="_blank" rel="noopener noreferrer">
                    Listing
                  </a>
                )}
              </div>
            </div>
          ))}
        </>
      )}

      {fromMe.length > 0 && (
        <>
          <h2 className="section-title">Waiting for {who}</h2>
          {fromMe.map((d) => (
            <div className="date-item" key={d.id}>
              <h3>{planTitle(d)}</h3>
              <p>{d.ask === "declined" ? `${Who} passed on this one.` : line(d)}</p>
              <div className="chips">
                <button type="button" className="chip" onClick={() => onRemove(d.id)}>
                  {d.ask === "declined" ? "Remove" : "Take it back"}
                </button>
              </div>
            </div>
          ))}
        </>
      )}
      {upcoming.length + past.length + forMe.length + fromMe.length === 0 && (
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
