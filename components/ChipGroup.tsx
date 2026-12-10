"use client";

import type { ReactNode } from "react";

export interface ChipOption<T extends string> {
  value: T;
  label: ReactNode;
  /** small grey text after the label, such as "about 15 min" */
  hint?: string;
}

/** A row of large, single-choice chips. With `clearable`, tapping the chosen one again clears it. */
export function ChipGroup<T extends string>({
  label,
  options,
  value,
  onChange,
  clearable,
}: {
  label: string;
  options: ChipOption<T>[];
  value: T | null;
  onChange: (value: T | null) => void;
  clearable?: boolean;
}) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            className="chip"
            aria-pressed={on}
            onClick={() => onChange(on && clearable ? null : o.value)}
          >
            {o.label}
            {o.hint && <small>{o.hint}</small>}
          </button>
        );
      })}
    </div>
  );
}
