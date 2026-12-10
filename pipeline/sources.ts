import { ROBOTS_TOKEN, USER_AGENT } from "../lib/site";

export { ROBOTS_TOKEN, USER_AGENT };

/**
 * How close a source is to the original listing. Used by dedupe to keep the
 * most original version of an event that runs in several places.
 * 3 = the organizer, 2 = a local newsroom, 1 = a listings aggregator.
 */
export type Originality = 1 | 2 | 3;

export interface Source {
  id: string;
  name: string;
  url: string;
  homepage: string;
  /** events = dated listings for this week; openings = restaurant openings posts only */
  use: "events" | "openings";
  originality: Originality;
  enabled: boolean;
  notes?: string;
}

export const MAX_ITEMS_PER_FEED = 40;

// Official RSS or Atom feeds only (PLAN.md section 6). Respect robots.txt.
// Never scrape, never work around a block.
export const SOURCES: Source[] = [
  {
    id: "funcheap",
    name: "Funcheap",
    url: "https://feeds.feedburner.com/funcheapsf_recent_added_events",
    homepage: "https://sf.funcheap.com/",
    use: "events",
    originality: 1,
    enabled: true,
    notes:
      "Recently added events, the backbone for this week. Only 10 items per fetch and they can arrive in bursts, so the collector polls every 2 hours. Titles carry the date and price ('12/11/26: Name - FREE'). Multi-day events appear once per date.",
  },
  {
    id: "berkeleyside",
    name: "Berkeleyside",
    url: "https://www.berkeleyside.org/feed",
    homepage: "https://www.berkeleyside.org/",
    use: "openings",
    originality: 2,
    enabled: true,
    notes:
      "Main feed. Keep only Nosh openings posts, by title and category. The Nosh openings tag feed was refused under robots.txt on 2026-12-10, so it is not used.",
  },
  {
    id: "oaklandside",
    name: "The Oaklandside",
    url: "https://oaklandside.org/feed/",
    homepage: "https://oaklandside.org/",
    use: "openings",
    originality: 2,
    enabled: true,
    notes: "Main feed. Keep only Nosh openings posts.",
  },
];

export function sourceById(id: string): Source | undefined {
  return SOURCES.find((s) => s.id === id);
}
