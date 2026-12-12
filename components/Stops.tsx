import { ExternalLink } from "lucide-react";
import type { CSSProperties } from "react";
import type { StopView } from "@/lib/format";
import { groupVars } from "./KindChip";

/**
 * The stops of a date in the order they happen, each on its own: a number, its
 * name, a line about it, and a rail between the numbers. A date with two stops
 * is never one run-on title ("A, then B"), because nobody can see where one
 * ends and the other starts. `size` is "lead" where the stops are the headline
 * (the card, the plan on the home screen) and "row" in a list (Our dates).
 */
export function Stops({ stops, size = "lead", style }: { stops: StopView[]; size?: "lead" | "row"; style?: CSSProperties }) {
  return (
    <ol className="stops" data-size={size} style={style}>
      {stops.map((s, i) => (
        <li className="stop" key={s.key} style={s.group ? groupVars(s.group) : undefined} data-plain={!s.group || undefined}>
          <span className="stop-n" aria-hidden="true">
            {i + 1}
          </span>
          <div>
            <div className="stop-name">{s.name}</div>
            {s.line && <div className="stop-line">{s.line}</div>}
            {s.url && (
              // Each stop carries the way to its own page: tickets, prices and times are one tap from its name.
              <a className="stop-link" href={s.url} target="_blank" rel="noopener noreferrer">
                {s.urlLabel ?? "Website"}
                <ExternalLink aria-hidden="true" />
              </a>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
