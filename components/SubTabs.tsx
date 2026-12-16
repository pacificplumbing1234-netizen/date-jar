"use client";

import { useLayoutEffect, useRef } from "react";

export interface SubTab<T extends string> {
  value: T;
  label: string;
  /** how many things that view holds, said small after its name */
  count?: number;
}

/**
 * A page's own views, as words on a hairline with a rule under the one showing: What's on by
 * 7 days or 30, Our dates as dates or photos. Bubbles are kept for choices and filters, so a
 * page never opens with rows of them (Blake, 2026-12-13). The rule is one line that glides from
 * one word to the next (Blake, 2026-12-15), so the eye is carried to the view that opened. Left
 * and right arrows move between the views, as tabs do.
 */
export function SubTabs<T extends string>({ label, tabs, value, onChange }: { label: string; tabs: SubTab<T>[]; value: T; onChange: (value: T) => void }) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const rule = useRef<HTMLSpanElement>(null);
  const at = tabs.findIndex((t) => t.value === value);

  // The rule is as wide as the row and scaled down to the word it sits under. Only its transform
  // changes, so the glide stays smooth while a long list is being drawn below it.
  useLayoutEffect(() => {
    const line = rule.current;
    const row = line?.parentElement;
    if (!line || !row) return;
    const place = () => {
      const tab = buttons.current[at]?.getBoundingClientRect();
      const whole = row.getBoundingClientRect();
      if (tab && whole.width > 0) line.style.transform = `translateX(${tab.left - whole.left}px) scaleX(${tab.width / whole.width})`;
    };
    /** Under its word at once: the first time, and when a count changes the width of a word. */
    const jump = () => {
      line.style.transition = "none";
      place();
      void line.offsetWidth;
      line.style.transition = "";
    };
    if (line.style.transform) place();
    else jump();
    let seen = false;
    const widths = new ResizeObserver(() => {
      if (seen) jump();
      seen = true; // it always reports once on being asked to watch
    });
    for (const tab of buttons.current) if (tab) widths.observe(tab);
    widths.observe(row);
    return () => widths.disconnect();
  }, [at]);

  const move = (to: number) => {
    const next = (to + tabs.length) % tabs.length;
    onChange(tabs[next].value);
    buttons.current[next]?.focus();
  };
  return (
    <div className="subtabs" role="tablist" aria-label={label}>
      {tabs.map((t, i) => {
        const on = t.value === value;
        return (
          <button
            key={t.value}
            ref={(el) => {
              buttons.current[i] = el;
            }}
            type="button"
            role="tab"
            className="subtab"
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(t.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight") {
                e.preventDefault();
                move(i + 1);
              } else if (e.key === "ArrowLeft") {
                e.preventDefault();
                move(i - 1);
              }
            }}
          >
            {t.label}
            {t.count !== undefined && <small>{t.count}</small>}
          </button>
        );
      })}
      <span ref={rule} className="subtabs-rule" aria-hidden="true" />
    </div>
  );
}
