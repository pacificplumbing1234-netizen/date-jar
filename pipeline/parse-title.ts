// Code first (PLAN.md section 7): Funcheap titles look like
//   12/11/26: Walnut Creek on Ice ('Til Jan. 18, 2027) - $23.95
// A few regular expressions get the date, a clean title and the price for
// almost every listing, so the model only fills in what code cannot.

export interface ParsedPrice {
  free: boolean;
  minPerPerson: number | null;
  maxPerPerson: number | null;
  note: string | null;
}

export interface ParsedTitle {
  /** YYYY-MM-DD, or null when the title has no date we can read */
  date: string | null;
  /** date prefix, price and trailing brackets removed */
  title: string;
  /** null when the title does not state a price */
  price: ParsedPrice | null;
  /** text from trailing brackets ("SF", "Dec. 8-27"), useful for finding the place */
  hints: string[];
}

/** Straight quotes and plain hyphens: feeds are full of curly ones. */
export function plainPunctuation(s: string): string {
  return s
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/\s*[‒-―]\s*/g, " - ")
    .replace(/…/g, "...")
    .replace(/\s+/g, " ")
    .trim();
}

const money = (s: string) => Number(s.replace(/[$,\s]/g, ""));

export function parsePrice(raw: string): ParsedPrice | null {
  const s = raw.trim();
  if (/^free\b/i.test(s)) {
    const rest = s.replace(/^free\b\*?/i, "").replace(/^[\s,(-]+|[\s)]+$/g, "");
    return { free: true, minPerPerson: 0, maxPerPerson: 0, note: rest || null };
  }
  const m = /^\$\s?(\d[\d,]*(?:\.\d{1,2})?)(?:\s*(?:-|to)\s*\$?\s?(\d[\d,]*(?:\.\d{1,2})?))?(\+)?(.*)$/i.exec(s);
  if (!m) return null;
  const lo = money(m[1]);
  const hi = m[2] ? money(m[2]) : m[3] ? null : lo;
  if (!Number.isFinite(lo)) return null;
  const rest = (m[4] ?? "").replace(/^[\s,*(-]+|[\s)]+$/g, "");
  return { free: false, minPerPerson: lo, maxPerPerson: hi !== null && Number.isFinite(hi) ? Math.max(lo, hi) : null, note: rest || null };
}

export function parseListingTitle(rawTitle: string): ParsedTitle {
  let s = plainPunctuation(rawTitle);
  let date: string | null = null;

  const d = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})\s*:\s*/.exec(s);
  if (d) {
    const month = Number(d[1]);
    const day = Number(d[2]);
    const year = d[3].length === 2 ? 2000 + Number(d[3]) : Number(d[3]);
    const check = new Date(Date.UTC(year, month - 1, day));
    // Rejects 2/30 and the like.
    if (check.getUTCFullYear() === year && check.getUTCMonth() === month - 1 && check.getUTCDate() === day) {
      date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
    s = s.slice(d[0].length);
  }

  // Price is the last " - " segment when it starts with FREE or a dollar sign.
  let price: ParsedPrice | null = null;
  const cut = s.lastIndexOf(" - ");
  if (cut > 0) {
    const maybe = parsePrice(s.slice(cut + 3));
    if (maybe) {
      price = maybe;
      s = s.slice(0, cut);
    }
  }

  // Trailing brackets hold date ranges and places, not part of the name.
  const hints: string[] = [];
  for (;;) {
    const m = /\s*\(([^()]*)\)\s*$/.exec(s);
    if (!m) break;
    hints.unshift(m[1].trim());
    s = s.slice(0, m.index);
  }
  // Promo prefixes are noise ("$2 Off: ...").
  s = s.replace(/^\$\d+(?:\.\d\d)?\s+off\s*:\s*/i, "").replace(/^\d+%\s+off\s*:\s*/i, "");

  return { date, title: s.trim(), price, hints };
}

/** Same event, different listing: compare titles without case, digits of the year, or punctuation. */
export function titleKey(title: string): string {
  return title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\b20\d\d\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
