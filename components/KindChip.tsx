import type { CSSProperties } from "react";
import type { Group, Kind } from "@/lib/schema";

const GROUP_COLOR: Record<Group, string> = {
  outdoors: "var(--color-outdoors)",
  food: "var(--color-food)",
  culture: "var(--color-culture)",
  active: "var(--color-active)",
  events: "var(--color-events)",
  home: "var(--color-home)",
  "micro-adventure": "var(--color-micro)",
};

/** Sets --accent for a card or sheet so everything inside picks up the group's color. */
export function groupVars(group: Group): CSSProperties {
  return { "--accent": GROUP_COLOR[group] } as CSSProperties;
}

export function KindChip({ kind }: { kind: Kind }) {
  return (
    <span className="kind-chip" style={groupVars(kind.group)}>
      <i aria-hidden="true" />
      {kind.name}
    </span>
  );
}
