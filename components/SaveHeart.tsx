import { useId } from "react";

/** Lucide's heart, drawn here because the fill needs the same outline to stay inside. */
const HEART =
  "M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5";

/** A level of rose with a small wave on top, wider than the heart so it can slosh as it rises. */
const LEVEL = "M-6 0q3.5-2.6 7 0t7 0 7 0 7 0 7 0 7 0V27H-6z";

/**
 * The heart on a save button. It fills from the bottom up when the button around it is pressed
 * (`aria-pressed`) and drains when it is not; an idea that arrives already saved is simply full.
 * Nothing bursts out of it: the play belongs to locking a date in.
 */
export function SaveHeart() {
  const id = useId();
  return (
    <svg className="lucide save-heart" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <clipPath id={id}>
        <path d={HEART} />
      </clipPath>
      <g clipPath={`url(#${id})`}>
        <path className="save-level" d={LEVEL} />
      </g>
      <path d={HEART} />
    </svg>
  );
}
