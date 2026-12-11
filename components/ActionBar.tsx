"use client";

import { RefreshCw } from "lucide-react";
import type { ReactNode } from "react";

/**
 * The bar pinned to the bottom of a result: one turn each (a reroll, or three
 * more), then the main action. It is fixed, so nothing in it moves when the
 * card above changes height. Once both turns are used, a quiet line takes the
 * pills' place in the same slot and is read out politely.
 */
export function ActionBar({
  label,
  pill,
  used,
  onUse,
  spentLine,
  children,
}: {
  /** names the pair for screen readers, e.g. "Rerolls, one each" */
  label: string;
  /** each person's pill text */
  pill: (who: 0 | 1) => string;
  used: [boolean, boolean];
  onUse: (who: 0 | 1) => void;
  /** said once both turns are used */
  spentLine: string;
  children: ReactNode;
}) {
  const spent = used[0] && used[1];
  return (
    <div className="action-bar">
      <div className="turns" data-spent={spent}>
        <div className="rerolls" role="group" aria-label={label} inert={spent}>
          {([0, 1] as const).map((i) => (
            <button key={i} type="button" className="reroll" disabled={used[i]} onClick={() => onUse(i)}>
              <RefreshCw aria-hidden="true" />
              <span>{pill(i)}</span>
            </button>
          ))}
        </div>
        <p className="turns-done" role="status">
          {spent ? spentLine : ""}
        </p>
      </div>
      {children}
    </div>
  );
}
