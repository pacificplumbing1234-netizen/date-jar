"use client";

import { Check, Ellipsis, Plus, RefreshCw } from "lucide-react";
import { useState } from "react";
import { isPlan } from "@/lib/jar/doc";
import { agendaTime, listingLabel, planStops, planTitle } from "@/lib/format";
import { stateOf, usePhotoVersion } from "@/lib/photos/cache";
import type { SavedView } from "@/lib/picker/saved";
import { dayLabel, formatClock, monthDay, weekdayName } from "@/lib/picker/time";
import type { DateEntry, Rating, Scored } from "@/lib/picker/types";
import { RATING_LABELS } from "@/lib/storage";
import { ChipGroup } from "./ChipGroup";
import { SubTabs } from "./SubTabs";
import { JarMark } from "./JarMark";
import { NoteForm } from "./NoteForm";
import { PhotoViewer, type ViewerItem } from "./PhotoViewer";
import { AddPhotos, PhotoStrip, PhotoWall } from "./Photos";
import { StopSheet, type Adding } from "./SecondStop";
import { Stops } from "./Stops";
import { Working } from "./Working";

const RATINGS: Rating[] = ["again", "good", "nope"];

/** A saved idea in one line: its day and time when it has one, else what kind of date it is, and where. */
function savedLine(c: Scored, today: string): string {
  const dated = c.type === "event" || c.type === "annual" || c.type === "recurring";
  const t = agendaTime(c);
  const when = dated ? `${dayLabel(c.date, today)}${t.exact ? `, ${t.text}` : ""}` : c.kind.name;
  return [when, c.place?.label].filter(Boolean).join(" · ");
}

/**
 * A date's name and the line under it. With two stops, each stop is on its own
 * (the line goes under the first idea) and the run-on title is only read aloud.
 */
function DateHead({ d, line }: { d: DateEntry; line: string }) {
  if (!d.then)
    return (
      <>
        <h3>{d.title}</h3>
        <p>{line}</p>
      </>
    );
  return (
    <>
      <h3 className="sr-only">{planTitle(d)}</h3>
      <Stops stops={planStops(d, line)} size="row" />
    </>
  );
}

/**
 * Planned and past dates, one of the three tabs, with what the two of us saved
 * for later in between. Ratings feed the picker: Again lifts a kind, Not for
 * us sinks it. A past date can carry one line to remember it by, and its
 * photos: in a row under the date, and all together under "Photos".
 */
export function DatesView({
  dates,
  today,
  onRate,
  onRemove,
  onSurprise,
  locating,
  me,
  partner,
  onAnswer,
  saved,
  onOpenSaved,
  onUnsave,
  onNote,
  onAddPhotos,
  onRemovePhoto,
  stopsFor,
}: {
  dates: DateEntry[];
  today: string;
  onRate: (id: string, rating: Rating | undefined) => void;
  onRemove: (id: string) => void;
  /** the empty state's one way forward: draw an idea */
  onSurprise: () => void;
  /** an idea is waiting for the phone to say where it is */
  locating: boolean;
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
  /** photos picked for a date; resolves once they are on the phone */
  onAddPhotos: (d: DateEntry, files: File[]) => Promise<unknown>;
  onRemovePhoto: (item: ViewerItem) => void;
  /** a plan's second stop: what could be added, the one it has, and the ways to change it. Null when nothing can be offered. */
  stopsFor: (d: DateEntry) => Adding | null;
}) {
  // Which past date's line is being written. One at a time, so the list is never a wall of fields.
  const [writing, setWriting] = useState<string | null>(null);
  // The past date whose three dots are open: its rating can be changed and it can be removed. One at a time.
  const [editing, setEditing] = useState<string | null>(null);
  // Dates, or every photo together. The switch only appears once there is a photo to show.
  const [view, setView] = useState<"dates" | "photos">("dates");
  // The photo open full screen, and whether swiping stays within its date or runs through them all.
  const [viewing, setViewing] = useState<{ id: string; scope: string } | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  // The plan whose second stops are listed in the sheet. It is kept while the sheet closes, so the list does not empty on the way out.
  const [stops, setStops] = useState<{ id: string; open: boolean } | null>(null);
  usePhotoVersion();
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
  // Dates with photos, newest first.
  const pictured = dates.filter((d) => isPlan(d) && (d.photos?.length ?? 0) > 0).sort((a, b) => b.date.localeCompare(a.date));
  const photoCount = pictured.reduce((n, d) => n + (d.photos?.length ?? 0), 0);
  const showing = photoCount > 0 ? view : "dates";
  // What the viewer pages through: only pictures this phone has (one still on its way has nothing to show).
  const items: ViewerItem[] = viewing
    ? pictured
        .filter((d) => viewing.scope === "all" || d.id === viewing.scope)
        .flatMap((d) => (d.photos ?? []).filter((ph) => stateOf(ph.id) === "have").map((photo) => ({ photo, date: d })))
    : [];
  const add = async (d: DateEntry, files: File[]) => {
    setAdding(d.id);
    try {
      await onAddPhotos(d, files);
    } finally {
      setAdding(null);
    }
  };
  const stopDate = stops ? upcoming.find((d) => d.id === stops.id) : undefined;
  const stopAdd = stopDate ? stopsFor(stopDate) : null;
  const strip = (d: DateEntry) =>
    (d.photos?.length ?? 0) > 0 && <PhotoStrip date={d} today={today} busy={adding === d.id} onOpen={(id) => setViewing({ id, scope: d.id })} onAdd={(files) => void add(d, files)} />;

  return (
    <section className="page" aria-labelledby="dates-title">
      <h1 id="dates-title" className="page-title">
        Our dates
      </h1>
      {partner && <p className="page-sub">Shared with {who}.</p>}
      {photoCount > 0 && (
        <div className="page-switch">
          <SubTabs<"dates" | "photos">
            label="Show"
            value={showing}
            onChange={setView}
            tabs={[
              { value: "dates", label: "Dates" },
              { value: "photos", label: "Photos", count: photoCount },
            ]}
          />
        </div>
      )}
      {stopDate && stopAdd && (
        <StopSheet open={Boolean(stops?.open)} onOpenChange={(open) => setStops((s) => s && { ...s, open })} title={stopDate.title} add={stopAdd} />
      )}
      <PhotoViewer items={items} startId={items.length > 0 ? (viewing?.id ?? null) : null} today={today} onClose={() => setViewing(null)} onRemove={onRemovePhoto} />

      {showing === "photos" && (
        <PhotoWall
          dates={pictured}
          today={today}
          onOpen={(id) => setViewing({ id, scope: "all" })}
          foot={`${partner ? `Shared with ${who} only.` : "Kept on this phone."} Where a photo was taken is removed before it is kept.`}
        />
      )}
      {showing === "dates" && (
        <>

      {forMe.length > 0 && (
        <>
          <h2 className="section-title">Waiting for you</h2>
          {forMe.map((d) => (
            <div className="date-item" key={d.id}>
              <DateHead d={d} line={line(d)} />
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
                    {listingLabel(d.refType)}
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
              <DateHead d={d} line={d.ask === "declined" ? `${Who} passed on this one.` : line(d)} />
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
          <button type="button" className="btn btn-primary" onClick={onSurprise} aria-busy={locating}>
            <Working on={locating}>Surprise us</Working>
          </button>
        </div>
      )}

      {upcoming.length > 0 && (
        <>
          <h2 className="section-title">Coming up</h2>
          {upcoming.map((d) => {
            const stop = stopsFor(d);
            return (
            <div className="date-item" key={d.id}>
              <DateHead d={d} line={line(d)} />
              {/* A chosen second stop carries its own controls right under it, as on the card. */}
              {d.then && stop && (
                <div className="stop-actions">
                  {stop.onShuffle && (
                    <button type="button" className="stop-action" onClick={stop.onShuffle}>
                      <RefreshCw aria-hidden="true" />
                      Another
                    </button>
                  )}
                  {stop.total > 0 && (
                    <button type="button" className="stop-action" onClick={() => setStops({ id: d.id, open: true })}>
                      All {stop.total}
                    </button>
                  )}
                  <button type="button" className="stop-action" onClick={stop.onRemove}>
                    Remove
                  </button>
                </div>
              )}
              <div className="chips">
                {!d.then && stop && stop.total > 0 && (
                  <button type="button" className="chip" onClick={() => setStops({ id: d.id, open: true })}>
                    <Plus aria-hidden="true" />
                    Add a second stop
                  </button>
                )}
                {d.mapsUrl && (
                  <a className="chip" href={d.mapsUrl} target="_blank" rel="noopener noreferrer">
                    Map
                  </a>
                )}
                {/* With two stops each stop carries its own link above. */}
                {d.url && !d.then && (
                  <a className="chip" href={d.url} target="_blank" rel="noopener noreferrer">
                    {listingLabel(d.refType)}
                  </a>
                )}
                {/* The night itself: photos can go on as they are taken. */}
                {d.date === today && !d.photos?.length && (
                  <AddPhotos className="chip" disabled={adding === d.id} onFiles={(files) => void add(d, files)}>
                    {adding === d.id ? "Adding…" : "Add photos"}
                  </AddPhotos>
                )}
                <button type="button" className="chip" onClick={() => onRemove(d.id)}>
                  Cancel it
                </button>
              </div>
              {d.date === today && strip(d)}
            </div>
            );
          })}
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
              <DateHead d={d} line={`${weekdayName(d.date, true)}, ${monthDay(d.date)}${d.where ? ` · ${d.where}` : ""}`} />
              {d.note && writing !== d.id && <p className="date-note">{d.note}</p>}
              {strip(d)}
              {/* A question that has been answered shows its answer. The three choices come back behind the dots. */}
              <div className="date-rate">
                {d.rating && editing !== d.id ? (
                  <span className="rated">{RATING_LABELS[d.rating]}</span>
                ) : (
                  <ChipGroup
                    label={`How was ${d.title}?`}
                    clearable
                    value={d.rating ?? null}
                    onChange={(v) => onRate(d.id, v ?? undefined)}
                    options={RATINGS.map((r) => ({ value: r, label: RATING_LABELS[r] }))}
                  />
                )}
                <button
                  type="button"
                  className="date-dots"
                  aria-expanded={editing === d.id}
                  aria-label={`More for ${d.title}`}
                  onClick={() => setEditing(editing === d.id ? null : d.id)}
                >
                  <Ellipsis aria-hidden="true" />
                </button>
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
                {!d.photos?.length && (
                  <AddPhotos className="text-btn" disabled={adding === d.id} onFiles={(files) => void add(d, files)}>
                    {adding === d.id ? "Adding…" : "Add photos"}
                  </AddPhotos>
                )}
                {/* A date marked "Not for us" is not asked about again, though a line already written can be changed. */}
                {/* An empty line is an invitation and stays in view; changing one that is written waits behind the dots. */}
                {writing !== d.id && (d.note ? editing === d.id : d.rating !== "nope") && (
                  <button type="button" className="text-btn" onClick={() => setWriting(d.id)}>
                    {d.note ? "Change the line" : "Add a line to remember it"}
                  </button>
                )}
                {editing === d.id && (
                  <button type="button" className="text-btn" onClick={() => onRemove(d.id)}>
                    We did not go, remove it
                  </button>
                )}
              </div>
            </div>
          ))}
        </>
      )}
        </>
      )}
    </section>
  );
}
