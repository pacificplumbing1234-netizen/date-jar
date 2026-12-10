import type { RawItem } from "./normalize";
import { sourceById } from "./sources";
import type { SeenFile } from "./store";

const STOPWORDS = new Set(
  "a an and are as at be been but by can could did do does for from had has have how in into is it its may might more most new of on or our over says said study than that the their these this to was were what when which who why will with would you your after about amid first".split(
    " ",
  ),
);

export function titleTokens(title: string): Set<string> {
  const tokens = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t))
    // Light stemming so "turtles" and "turtle" match.
    .map((t) => (t.length > 4 && t.endsWith("s") && !t.endsWith("ss") ? t.slice(0, -1) : t));
  return new Set(tokens);
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  return inter / (a.size + b.size - inter);
}

export const NEAR_DUPLICATE = 0.6;

function originality(item: RawItem): number {
  return sourceById(item.sourceId)?.originality ?? 1;
}

/** Prefer the more original source, then the richer item. */
function better(a: RawItem, b: RawItem): RawItem {
  const oa = originality(a);
  const ob = originality(b);
  if (oa !== ob) return oa > ob ? a : b;
  if (Boolean(a.imageUrl) !== Boolean(b.imageUrl)) return a.imageUrl ? a : b;
  if (a.description.length !== b.description.length) {
    return a.description.length > b.description.length ? a : b;
  }
  return (a.publishedAt ?? "") <= (b.publishedAt ?? "") ? a : b;
}

export interface DedupeCounts {
  input: number;
  exactUrl: number;
  nearDuplicate: number;
  alreadyPublished: number;
  kept: number;
}

export function dedupe(
  items: RawItem[],
  seen: SeenFile,
): { kept: RawItem[]; counts: DedupeCounts } {
  const counts: DedupeCounts = {
    input: items.length,
    exactUrl: 0,
    nearDuplicate: 0,
    alreadyPublished: 0,
    kept: 0,
  };

  // 1. Exact URL (same id) across feeds.
  const byId = new Map<string, RawItem>();
  for (const item of items) {
    const existing = byId.get(item.id);
    if (existing) {
      counts.exactUrl++;
      byId.set(item.id, better(existing, item));
    } else {
      byId.set(item.id, item);
    }
  }

  // 2. Same story we already published under another URL in the last 30 days.
  const publishedTitles = Object.values(seen.items)
    .filter((e) => e.r === "published" && e.t)
    .map((e) => titleTokens(e.t!));

  // 3. Near-duplicate titles within this run.
  const kept: { item: RawItem; tokens: Set<string> }[] = [];
  for (const item of byId.values()) {
    const tokens = titleTokens(item.title);
    if (publishedTitles.some((p) => jaccard(tokens, p) >= NEAR_DUPLICATE)) {
      counts.alreadyPublished++;
      continue;
    }
    const dupIndex = kept.findIndex((k) => jaccard(tokens, k.tokens) >= NEAR_DUPLICATE);
    if (dupIndex === -1) {
      kept.push({ item, tokens });
    } else {
      counts.nearDuplicate++;
      const winner = better(kept[dupIndex].item, item);
      if (winner !== kept[dupIndex].item) kept[dupIndex] = { item: winner, tokens };
    }
  }

  counts.kept = kept.length;
  return { kept: kept.map((k) => k.item), counts };
}

/** Our own headlines for the same event look alike even when the feed titles did not. */
export const REPEAT_HEADLINE = 0.4;

/**
 * Second pass after enrichment: two outlets covering one event can slip past
 * title dedupe when their feed titles differ. Pass items strongest first; the
 * first of each look-alike pair is kept.
 */
export function dropRepeatHeadlines<T extends { headline: string }>(
  items: T[],
): { kept: T[]; dropped: T[] } {
  const kept: { item: T; tokens: Set<string> }[] = [];
  const dropped: T[] = [];
  for (const item of items) {
    const tokens = titleTokens(item.headline);
    if (kept.some((k) => jaccard(tokens, k.tokens) >= REPEAT_HEADLINE)) dropped.push(item);
    else kept.push({ item, tokens });
  }
  return { kept: kept.map((k) => k.item), dropped };
}
