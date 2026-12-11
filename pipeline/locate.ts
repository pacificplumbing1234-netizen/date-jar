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
/** The city in a street address: "Civic Center Plaza, 2600 Barrett Ave, Richmond, CA 94804" gives "Richmond". */
export function addressCity(text: string): string | null {
  return /,\s*([^,|]+?),\s*CA\b/.exec(text)?.[1]?.trim() ?? null;
}

const KM_PER_DEG = 111;
const kmApart = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) =>
  Math.hypot((a.lat - b.lat) * KM_PER_DEG, (a.lng - b.lng) * KM_PER_DEG * Math.cos((a.lat * Math.PI) / 180));

/**
 * `locate`, then two checks on the answer.
 * 1. When the listing gives a street address, the city in that address is a
 *    fact. A match more than 8 km from that city is a lookalike name ("Civic
 *    Center Plaza" in Richmond is not San Francisco's Civic Center), so the
 *    address wins. A match inside the city (a neighborhood) is kept: it is
 *    more exact.
 * 2. A one-place source knows where it is. When the text only got as far as
 *    its city, or nowhere, the source's own zone is used.
 */
export function locateListing(
  sources: (string | null | undefined)[],
  address: string | null | undefined,
  home: { city?: string; zone?: string } | undefined,
  venues: Venue[],
  places: Place[],
): Located {
  let found = locate(sources, venues, places);
  const city = address ? addressCity(address) : null;
  const cityPlace = city ? longestAlias(norm(city), places) : null;
  if (cityPlace) {
    const at = places.find((pl) => pl.id === found.zone);
    if (!at || kmApart(at, cityPlace) > 8) found = { zone: cityPlace.id, venue: found.venue, how: "place" };
  }
  if (home?.zone) {
    const homeCity = home.city ? longestAlias(norm(home.city), places) : null;
    if (found.zone === "unknown" || (found.how === "place" && homeCity && found.zone === homeCity.id)) {
      found = { ...found, zone: home.zone };
    }
  }
  return found;
}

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
