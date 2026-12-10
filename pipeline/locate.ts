// Events get a zone, never a geocode (PLAN.md section 7): a known venue first,
// then a city or neighborhood named in the listing, else "unknown" (the card
// then says the location is approximate and links the listing).
import type { Place, Venue } from "../lib/schema";

export interface Located {
  zone: string;
  /** venue name when a known venue matched */
  venue: string | null;
  how: "venue" | "place" | "unknown";
}

const norm = (s: string) => ` ${s.toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, " ")} `;

function longestAlias<T extends { aliases: string[] }>(text: string, list: T[]): T | null {
  let best: { item: T; len: number } | null = null;
  for (const item of list) {
    for (const alias of item.aliases) {
      const a = alias.toLowerCase();
      // Word-ish boundary on both sides so "albany" does not match inside another word.
      const at = text.indexOf(a);
      if (at === -1) continue;
      const before = text[at - 1] ?? " ";
      const after = text[at + a.length] ?? " ";
      if (/[a-z0-9]/.test(before) || /[a-z0-9]/.test(after)) continue;
      if (!best || a.length > best.len) best = { item, len: a.length };
    }
  }
  return best?.item ?? null;
}

/**
 * `sources` are searched in order of trust: feed categories, bracket hints from
 * the title, the title itself, what the model read out of the text, then the
 * description. Within one source the most specific (longest) name wins.
 */
export function locate(sources: (string | null | undefined)[], venues: Venue[], places: Place[]): Located {
  const texts = sources.filter((s): s is string => Boolean(s)).map(norm);
  for (const t of texts) {
    const v = longestAlias(t, venues);
    if (v) return { zone: v.zone, venue: v.name, how: "venue" };
  }
  for (const t of texts) {
    const p = longestAlias(t, places);
    if (p) return { zone: p.id, venue: null, how: "place" };
  }
  return { zone: "unknown", venue: null, how: "unknown" };
}
