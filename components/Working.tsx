import type { ReactNode } from "react";

/**
 * A button that is waiting on something. Wrap its words, or only its icon: a small turning ring
 * takes their place while `on`, and the words keep their room, so the button never changes size.
 * The ring waits a beat before it shows, so a quick answer does not flash one. No percentage: how
 * long a lookup takes is not known, and the app never makes a number up.
 *
 * The button itself says `aria-busy` and is not disabled for the wait, so it stays its own color
 * and keeps the focus. Whatever it calls has to ignore a second tap.
 */
export function Working({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <span className="working" data-on={on || undefined}>
      <span className="working-face">{children}</span>
      <span className="working-ring" aria-hidden="true" />
    </span>
  );
}
