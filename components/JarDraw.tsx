import type { Group } from "@/lib/schema";
import { groupVars } from "./KindChip";

/**
 * The beat before a first draw: the jar, lit in the color of the kind that was
 * drawn, lifts its lid as the card rises over it. Decoration only. It never
 * holds the card back, it is gone inside half a second, and it does not play
 * for a reroll or under Reduce Motion (app/globals.css, "the reveal").
 */
export function JarDraw({ group }: { group: Group }) {
  return (
    <div className="jar-draw" style={groupVars(group)} aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
        <path className="jar-lid" d="M8.5 3.5h7" />
        <path d="M8 7h8c1.7 1.2 2.6 2.9 2.6 4.9v5A3.1 3.1 0 0 1 15.5 20h-7a3.1 3.1 0 0 1-3.1-3.1v-5C5.4 9.9 6.3 8.2 8 7z" />
        <path d="M12 16.8s-2.9-1.8-2.9-3.9a1.6 1.6 0 0 1 2.9-.9 1.6 1.6 0 0 1 2.9.9c0 2.1-2.9 3.9-2.9 3.9z" fill="currentColor" stroke="none" />
      </svg>
    </div>
  );
}
