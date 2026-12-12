"use client";

import { Check, Sparkles } from "lucide-react";
import { useState } from "react";
import { isPlan } from "@/lib/jar/doc";
import { agendaTime, planTitle } from "@/lib/format";
import type { SavedView } from "@/lib/picker/saved";
import { dayLabel, formatClock, monthDay, weekdayName } from "@/lib/picker/time";
import type { DateEntry, Rating, Scored } from "@/lib/picker/types";
import { RATING_LABELS } from "@/lib/storage";
import { ChipGroup } from "./ChipGroup";
import { JarMark } from "./JarMark";
import { NoteForm } from "./NoteForm";

const RATINGS: Rating[] = ["again", "good", "nope"];

/** A saved idea in one line: its day and time when it has one, else what kind of date it is, and where. */
function savedLine(c: Scored, today: string): string {
  const dated = c.type === "event" || c.type === "annual" || c.type === "recurring";
  const t = agendaTime(c);
  const when = dated ? `${dayLabel(c.date, today)}${t.exact ? `, ${t.text}` : ""}` : c.kind.name;
  return [when, c.place?.label].filter(Boolean).join(" · ");
}

/**
 * Planned and past dates, one of the three tabs, with what the two of us saved
 * for later in between. Ratings feed the picker: Again lifts a kind, Not for
 * us sinks it. A past date can carry one line to remember it by.
 */
export function DatesView({
  dates,
  today,
  onRate,
  onRemove,
  onSurprise,
  me,
  partner,
  onAnswer,
  saved,
  onOpenSaved,
  onUnsave,
  onNote,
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
  /** saved for later, with the next day each can be done */
  saved: SavedView[];
  onOpenSaved: (c: Scored) => void;
  onUnsave: (refId: string) => void;
  /** one line about a past date; an empty line takes it away */
  onNote: (id: string, note: string) => void;
}) {
  // Which past date's line is being written. One at a time, so the list is never a wall of fields.
  const [writing, setWriting] = useState<string | null>(null);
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
  const nothing = upcoming.length + past.length + forMe.length + fromMe.length === 0;

  return (
    <section className="page" aria-labelledby="dates-title">
      <h1 id="dates-title" className="page-title">
        Our dates
      </h1>
      {(dates.length > 0 || saved.length > 0 || partner) && <p className="page-sub">{partner ? `Shared with ${who}.` : "Saved on this phone for now."}</p>}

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
      {nothing && saved.length === 0 && (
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

      {saved.length > 0 && (
        <>
          <h2 className="section-title">Saved for later</h2>
          {saved.map(({ idea, next }) => {
            const theirs = Boolean(partner && idea.by && idea.by !== me);
            return (
              <div className="date-item" key={idea.refId}>
                <h3>{idea.title}</h3>
                <p>
                  {next ? savedLine(next, today) : "Not on in the next month"}
                  {theirs ? ` · ${Who} saved it` : ""}
                </p>
                {/* Only when the catalog says so: a real last day, never a made-up hurry. */}
                {next?.timely.lastChanceLabel && <p className="date-last">{next.timely.lastChanceLabel}</p>}
                <div className="chips">
                  {next && (
                    <button type="button" className="chip" onClick={() => onOpenSaved(next)}>
                      See it
                    </button>
                  )}
                  <button type="button" className="chip" onClick={() => onUnsave(idea.refId)}>
                    Remove
                  </button>
                </div>
              </div>
            );
          })}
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
              {d.note && writing !== d.id && <p className="date-note">{d.note}</p>}
              <div className="mt-2.5">
                <ChipGroup
                  label={`How was ${d.title}?`}
                  clearable
                  value={d.rating ?? null}
                  onChange={(v) => onRate(d.id, v ?? undefined)}
                  options={RATINGS.map((r) => ({ value: r, label: RATING_LABELS[r] }))}
                />
              </div>
              {writing === d.id && (
                <NoteForm
                  initial={d.note ?? ""}
                  label={`One line about ${d.title}`}
                  onSave={(note) => {
                    onNote(d.id, note);
                    setWriting(null);
                  }}
                />
              )}
              <div className="date-more">
                {/* A date marked "Not for us" is not asked about again, though a line already written can be changed. */}
                {writing !== d.id && (d.note || d.rating !== "nope") && (
                  <button type="button" className="text-btn" onClick={() => setWriting(d.id)}>
                    {d.note ? "Change the line" : "Add a line to remember it"}
                  </button>
                )}
                <button type="button" className="text-btn" onClick={() => onRemove(d.id)}>
                  We did not go, remove it
                </button>
              </div>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
