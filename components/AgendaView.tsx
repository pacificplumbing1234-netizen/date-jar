"use client";

import { ChevronRight, CloudRain, Heart } from "lucide-react";
import { useMemo, useRef } from "react";
import { agendaDay, agendaLine, agendaTime, isFree, repeatWords } from "@/lib/format";
import { AGENDA_TYPES, agendaCounts, agendaFor, narrowAgenda, type Agenda, type AgendaPick } from "@/lib/picker/agenda";
import { daysBetween, formatClock, monthDay, weekdayName } from "@/lib/picker/time";
import type { Scored } from "@/lib/picker/types";
import { RAIN_LIKELY_PCT, windowWeather, type Forecast } from "@/lib/picker/weather";
import { ChipGroup } from "./ChipGroup";
import { groupVars } from "./KindChip";

export type AgendaSpan = "7" | "30";

/** "Today", "Tomorrow", then the weekday; the date rides along in a quieter voice. */
function dayHead(ymd: string, today: string): { main: string; sub: string } {
  const diff = daysBetween(today, ymd);
  const date = monthDay(ymd);
  if (diff === 0) return { main: "Today", sub: `${weekdayName(ymd, true)}, ${date}` };
  if (diff === 1) return { main: "Tomorrow", sub: `${weekdayName(ymd, true)}, ${date}` };
  return { main: weekdayName(ymd), sub: date };
}

function Row({ c, lead, line, exact, saved, onOpen }: { c: Scored; lead: string; line: { main: string; drive: string | null }; exact: boolean; saved: boolean; onOpen: (c: Scored) => void }) {
  return (
    <li>
      <button type="button" className="ag-row" style={groupVars(c.kind.group)} onClick={() => onOpen(c)}>
        <span className="ag-time" data-exact={exact}>
          {lead}
        </span>
        <span className="ag-body">
          <span className="ag-title">{c.title}</span>
          <span className="ag-line">
            <i aria-hidden="true" />
            <span>{line.main}</span>
            {line.drive && <span className="ag-drive">{line.drive}</span>}
            {isFree(c) && <b>Free</b>}
            {saved && <Heart className="ag-saved" aria-label="Saved" />}
          </span>
        </span>
        <ChevronRight className="ag-chevron" aria-hidden="true" />
      </button>
    </li>
  );
}

/**
 * What's on: every dated thing in the next week or month, in the order it
 * happens, so nothing is missed just because the jar did not draw it. A row is
 * a time, a name and one line; a tap opens the same details sheet the cards
 * use, with Lock it in. Something on several days (a weekly market in the
 * month view, lights that run nightly) is listed once, under the days.
 */
export function AgendaView({
  pool,
  today,
  forecast,
  span,
  onSpan,
  pick,
  onPick,
  onOpen,
  saved,
}: {
  /** every dated thing in the next 30 days (lib/picker/agenda.ts) */
  pool: Scored[];
  today: string;
  forecast: Forecast | null;
  span: AgendaSpan;
  onSpan: (span: AgendaSpan) => void;
  /** what the list is narrowed to */
  pick: AgendaPick;
  onPick: (pick: AgendaPick) => void;
  onOpen: (c: Scored) => void;
  /** what the two of us saved for later, by id */
  saved: ReadonlySet<string>;
}) {
  const week = useMemo(() => agendaFor(pool, today, 7), [pool, today]);
  const month = useMemo(() => agendaFor(pool, today, 30), [pool, today]);
  const whole: Agenda = span === "7" ? week : month;
  // The types on offer are the ones that have something in this stretch; the one picked stays even at zero.
  const counts = useMemo(() => agendaCounts(whole, saved), [whole, saved]);
  const every: { id: AgendaPick; label: string }[] = [{ id: "all", label: "All" }, { id: "saved", label: "Saved" }, { id: "free", label: "Free" }, ...AGENDA_TYPES.map((t) => ({ id: t.id, label: t.label }))];
  const choices = every.filter((c) => c.id === "all" || c.id === pick || counts[c.id] > 0);
  const agenda = useMemo(() => narrowAgenda(whole, pick, saved), [whole, pick, saved]);
  const picked = choices.find((c) => c.id === pick)?.label ?? "All";

  // The filter row stays in reach while the list scrolls. Picking a type from deep in
  // the list brings the top of the narrowed list back under it, so the eye is not lost.
  const top = useRef<HTMLDivElement>(null);
  const choose = (next: AgendaPick) => {
    onPick(next === pick ? "all" : next);
    const el = top.current;
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: "start" });
  };
  const rainy = (ymd: string) => (windowWeather(forecast, ymd, 9 * 60, 22 * 60)?.rainPct ?? 0) >= RAIN_LIKELY_PCT;

  return (
    <section className="page" aria-labelledby="agenda-title">
      <h1 id="agenda-title" className="page-title">
        What’s on
      </h1>
      <p className="page-sub">Everything with a date, so nothing slips past. Tap one to see it or lock it in.</p>
      <div className="page-switch">
        <ChipGroup<AgendaSpan>
          label="How far ahead"
          value={span}
          onChange={(v) => v && onSpan(v)}
          options={[
            { value: "7", label: "7 days", hint: String(week.count) },
            { value: "30", label: "30 days", hint: String(month.count) },
          ]}
        />
      </div>

      <div ref={top} className="ag-top" aria-hidden="true" />
      {whole.count > 0 && (
        <div className="ag-filters" role="group" aria-label="Show only">
          {choices.map((c) => (
            <button key={c.id} type="button" className="chip" aria-pressed={c.id === pick} onClick={() => choose(c.id)}>
              {c.label}
              {c.id !== "all" && <small>{counts[c.id]}</small>}
            </button>
          ))}
        </div>
      )}

      {whole.count === 0 && (
        <div className="empty">
          <h2>Nothing listed yet</h2>
          <p>New listings arrive every morning.</p>
        </div>
      )}
      {whole.count > 0 && agenda.count === 0 && (
        <div className="empty">
          <h2>Nothing under {picked} in these days</h2>
          <div className="mt-3">
            <button type="button" className="btn btn-primary btn-small" onClick={() => onPick("all")}>
              Show everything
            </button>
          </div>
        </div>
      )}

      {agenda.days.map((day) => {
        const head = dayHead(day.ymd, today);
        return (
          <section className="ag-day" key={day.ymd} aria-label={`${head.main}, ${head.sub}`}>
            <h2 className="ag-head">
              <span>
                {head.main}
                <small>{head.sub}</small>
              </span>
              {rainy(day.ymd) && (
                <em>
                  <CloudRain aria-hidden="true" />
                  Rain likely
                </em>
              )}
            </h2>
            <ul className="ag-list">
              {day.items.map((c) => {
                const t = agendaTime(c);
                return <Row key={c.id} c={c} lead={t.text} exact={t.exact} line={agendaLine(c)} saved={saved.has(c.refId)} onOpen={onOpen} />;
              })}
            </ul>
          </section>
        );
      })}

      {agenda.repeats.length > 0 && (
        <section className="ag-day" aria-label="On several days">
          <h2 className="ag-head">
            <span>
              On several days
              <small>next date shown</small>
            </span>
          </h2>
          <ul className="ag-list">
            {agenda.repeats.map(({ next, dates }) => {
              const t = agendaTime(next);
              const clock = t.exact ? `${t.text}${next.endMin !== null ? ` to ${formatClock(next.endMin)}` : ""}` : t.text.toLowerCase();
              return (
                <Row
                  key={next.refId}
                  c={next}
                  lead={agendaDay(next.date, today)}
                  exact
                  saved={saved.has(next.refId)}
                  line={{ main: [`${repeatWords(dates)}, ${clock}`, agendaLine(next, false).main].filter(Boolean).join(" · "), drive: agendaLine(next).drive }}
                  onOpen={onOpen}
                />
              );
            })}
          </ul>
        </section>
      )}

      {agenda.count > 0 && <p className="page-foot">New listings arrive every morning. Each one links to where it came from.</p>}
    </section>
  );
}
