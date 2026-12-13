"use client";

import { useRef } from "react";

export interface SubTab<T extends string> {
  value: T;
  label: string;
  /** how many things that view holds, said small after its name */
  count?: number;
}

/**
 * A page's own views, as words on a hairline with a rule under the one showing: What's on by
 * 7 days or 30, Our dates as dates or photos. Bubbles are kept for choices and filters, so a
 * page never opens with rows of them (Blake, 2026-12-13). Left and right arrows move between
 * the views, as tabs do.
 */
export function SubTabs<T extends string>({ label, tabs, value, onChange }: { label: string; tabs: SubTab<T>[]; value: T; onChange: (value: T) => void }) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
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
    </div>
  );
}
