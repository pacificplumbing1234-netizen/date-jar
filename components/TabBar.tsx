"use client";

import { CalendarDays, CalendarHeart } from "lucide-react";
import { JarMark } from "./JarMark";

export type Tab = "jar" | "on" | "dates";

const TABS: { id: Tab; label: string }[] = [
  { id: "jar", label: "Jar" },
  { id: "on", label: "What’s on" },
  { id: "dates", label: "Our dates" },
];

/**
 * The three places in the app: the jar that picks for you, the list of what is
 * on, and your own dates. Pinned to the bottom, where a thumb already is. It
 * steps aside while an idea is on screen, because the reroll and lock-in bar
 * lives in the same spot. `inert` is the first frame, before the phone's saved
 * state is read.
 */
export function TabBar({
  tab,
  onChange,
  datesDot,
  hidden,
  inert,
}: {
  tab: Tab;
  onChange?: (tab: Tab) => void;
  /** something in Our dates is waiting for an answer */
  datesDot?: boolean;
  /** an idea is on screen: the bar fades out and cannot be touched */
  hidden?: boolean;
  inert?: boolean;
}) {
  return (
    <nav className="tabbar" aria-label="Sections" data-hidden={hidden || undefined} inert={inert || hidden}>
      {TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          className="tab"
          aria-current={t.id === tab ? "page" : undefined}
          onClick={() => onChange?.(t.id)}
        >
          <span className="tab-icon">
            {t.id === "jar" ? <JarMark /> : t.id === "on" ? <CalendarDays aria-hidden="true" /> : <CalendarHeart aria-hidden="true" />}
            {t.id === "dates" && datesDot && <span className="dot" aria-hidden="true" />}
          </span>
          {t.label}
        </button>
      ))}
    </nav>
  );
}
