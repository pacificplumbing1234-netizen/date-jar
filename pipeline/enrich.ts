// npm run enrich   (also the last step of npm run pipeline)
//
// Fills in the time and the price a feed left out, from the event's own page:
// the same page the card links to. Blake allowed this on 2026-12-11, after
// seeing cards with no time and a guessed price next to listings that stated
// both. The feeds still decide what is on; a page is only read for those two
// facts, under these rules:
//
// - robots.txt first, every time. A page that says no is left alone for good.
// - One read per event, ever (data/pages.json remembers), at most one request
//   a second to any one site, and a cap on how many pages a run may read.
// - Only what the page states is kept (pipeline/pagefacts.ts). A time the feed
//   already gave is never overwritten.
// - Hand-added events are not touched: a person already read their pages.
import path from "node:path";
import { addDays, isoToPacific, pacific, pacificToDate } from "../lib/picker/time";
import { EventsFileSchema, type DatedEvent } from "../lib/schema";
import { fetchText } from "./fetch";
import { factsFromHtml, type PageFacts, type Span } from "./pagefacts";
import { allowedByRobots } from "./robots";
import { DATA_DIR, readJson, writeJson } from "./store";

export const PAGES_FILE = path.join(DATA_DIR, "pages.json");

/** What became of each event's page. Kept so a page is never asked for twice. */
export type PageLog = Record<
  string,
  {
    /** YYYY-MM-DD the page was read (or refused) */
    at: string;
    result: "read" | "not-allowed" | "failed";
    /** what the page added */
    time: boolean;
    price: boolean;
    /** how many times a failed read has been tried */
    tries?: number;
  }
>;

const MAX_PER_RUN = 80;
const MAX_TRIES = 2;
const GAP_MS = 1100;
const PAGE_BYTES = 1_500_000;

const dateOnly = (o: DatedEvent["occurrences"][number]) => !o.end && isoToPacific(o.start)?.minutes === 0;

/** What an event is still missing that its page might state. */
export function missing(e: DatedEvent): { time: boolean; price: boolean } {
  return {
    time: e.occurrences.some(dateOnly),
    price: !e.cost.free && e.cost.minPerPerson == null && e.cost.maxPerPerson == null,
  };
}

const at = (ymd: string, minutes: number) => pacificToDate(minutes >= 1440 ? addDays(ymd, 1) : ymd, minutes % 1440).toISOString();

/** The event with what its page states filled in. Only gaps are filled: nothing the feed gave is changed. */
export function applyFacts(e: DatedEvent, facts: PageFacts): { event: DatedEvent; time: boolean; price: boolean } {
  let time = false;
  const occurrences = e.occurrences.map((o) => {
    if (!dateOnly(o)) return o;
    const ymd = isoToPacific(o.start)!.ymd;
    const span: Span | null = facts.times[ymd] ?? facts.anyDay;
    if (!span) return o;
    time = true;
    return { start: at(ymd, span.startMin), ...(span.endMin !== null ? { end: at(ymd, span.endMin) } : {}) };
  });

  let price = false;
  let cost = e.cost;
  if (missing(e).price) {
    if (facts.price) {
      price = true;
      cost = { ...e.cost, free: facts.price.free, minPerPerson: facts.price.min, maxPerPerson: facts.price.max };
    } else if (facts.priceNote && !e.cost.note) {
      cost = { ...e.cost, note: facts.priceNote };
    }
  }
  return { event: { ...e, occurrences, cost }, time, price };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface EnrichCounts {
  asked: number;
  times: number;
  prices: number;
  notAllowed: number;
  failed: number;
  waiting: number;
}

/**
 * Reads the pages of events that are missing a time or a price, and returns
 * the events with what was found, plus the updated log of pages read.
 */
export async function enrichEvents(
  events: DatedEvent[],
  pages: PageLog,
  now: Date,
  log: (msg: string) => void,
  read: typeof fetchText = fetchText,
  allowed: typeof allowedByRobots = allowedByRobots,
  gapMs = GAP_MS,
): Promise<{ events: DatedEvent[]; pages: PageLog; counts: EnrichCounts }> {
  const today = pacific(now).ymd;
  const counts: EnrichCounts = { asked: 0, times: 0, prices: 0, notAllowed: 0, failed: 0, waiting: 0 };
  const out: PageLog = {};
  const lastAsked = new Map<string, number>();
  const next: DatedEvent[] = [];

  for (const e of events) {
    const before = pages[e.id];
    if (before) out[e.id] = before; // the log only keeps events that are still listed
    const gap = missing(e);
    const done = before && (before.result !== "failed" || (before.tries ?? 1) >= MAX_TRIES || before.at === today);
    if (e.id.startsWith("hand-") || (!gap.time && !gap.price) || done) {
      next.push(e);
      continue;
    }
    if (counts.asked >= MAX_PER_RUN) {
      counts.waiting++;
      next.push(e);
      continue;
    }

    let host: string;
    try {
      host = new URL(e.url).host;
    } catch {
      next.push(e);
      continue;
    }
    if (!(await allowed(e.url))) {
      counts.notAllowed++;
      out[e.id] = { at: today, result: "not-allowed", time: false, price: false };
      next.push(e);
      continue;
    }
    // One request a second to any one site, however many of its events are new.
    const wait = (lastAsked.get(host) ?? 0) + gapMs - Date.now();
    if (wait > 0) await sleep(wait);
    lastAsked.set(host, Date.now());
    counts.asked++;

    const res = await read(e.url, { timeoutMs: 12_000, maxBytes: PAGE_BYTES, accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5" });
    if (!res.ok) {
      counts.failed++;
      out[e.id] = { at: today, result: "failed", time: false, price: false, tries: (before?.tries ?? 0) + 1 };
      log(`page not read (${res.error ?? res.status}): ${e.title}`);
      next.push(e);
      continue;
    }
    const got = applyFacts(e, factsFromHtml(res.text));
    if (got.time) counts.times++;
    if (got.price) counts.prices++;
    out[e.id] = { at: today, result: "read", time: got.time, price: got.price };
    next.push(got.event);
  }
  return { events: next, pages: out, counts };
}

export const loadPages = (): PageLog => readJson<PageLog>(PAGES_FILE, {});

export function describe(c: EnrichCounts): string {
  const extra = [c.notAllowed && `${c.notAllowed} not allowed by the site`, c.failed && `${c.failed} could not be read`, c.waiting && `${c.waiting} left for the next run`].filter(Boolean);
  return `pages read: ${c.asked}, giving ${c.times} time(s) and ${c.prices} price(s)${extra.length ? ` (${extra.join(", ")})` : ""}`;
}

// ---- run on its own -----------------------------------------------------------------------

async function main() {
  const file = path.join(DATA_DIR, "events.json");
  const current = readJson<{ generatedAt?: string; events: DatedEvent[] }>(file, { events: [] });
  const log = (msg: string) => console.log(`[enrich] ${msg}`);
  const { events, pages, counts } = await enrichEvents(current.events ?? [], loadPages(), new Date(), log);
  log(describe(counts));
  if (process.argv.includes("--dry")) return log("dry run: nothing written");
  writeJson(file, EventsFileSchema.parse({ generatedAt: current.generatedAt ?? new Date().toISOString(), events }));
  writeJson(PAGES_FILE, pages);
}

if (/enrich\.ts$/.test(process.argv[1] ?? "")) {
  main().catch((err) => {
    console.error(`[enrich] FAILED: ${err instanceof Error ? err.message : err}`);
    process.exit(1);
  });
}
