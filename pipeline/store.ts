import fs from "node:fs";
import path from "node:path";
import type { RawItem } from "./normalize";

export const DATA_DIR = path.join(process.cwd(), "data");
export const INBOX_DIR = path.join(DATA_DIR, "inbox");
export const REPORT_DIR = path.join(DATA_DIR, "report");

export function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

export function writeJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + "\n", "utf8");
}

/** Today's date as YYYY-MM-DD in America/Los_Angeles. */
export function pacificDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

// ---- inbox -----------------------------------------------------------------
// Raw feed items, one file per Pacific day, written by the collector every two
// hours. The daily run reads them; nothing here is shown on the site.

export interface InboxItem extends RawItem {
  fetchedAt: string;
}

export const INBOX_KEEP_DAYS = 45;

function inboxFiles(): string[] {
  try {
    return fs
      .readdirSync(INBOX_DIR)
      .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
      .sort();
  } catch {
    return [];
  }
}

export function loadInbox(): InboxItem[] {
  return inboxFiles().flatMap((f) => readJson<InboxItem[]>(path.join(INBOX_DIR, f), []));
}

export function appendInbox(date: string, items: InboxItem[]): void {
  const file = path.join(INBOX_DIR, `${date}.json`);
  writeJson(file, [...readJson<InboxItem[]>(file, []), ...items]);
}

/** Deletes inbox files older than the keep window. Returns how many went. */
export function pruneInbox(today: string): number {
  const cutoff = new Date(`${today}T00:00:00Z`).getTime() - INBOX_KEEP_DAYS * 86_400_000;
  let removed = 0;
  for (const f of inboxFiles()) {
    if (new Date(`${f.slice(0, 10)}T00:00:00Z`).getTime() < cutoff) {
      fs.rmSync(path.join(INBOX_DIR, f));
      removed++;
    }
  }
  return removed;
}

// ---- seen.json -------------------------------------------------------------

export interface SeenEntry {
  /** day (YYYY-MM-DD) it was recorded */
  date: string;
  /**
   * kept: became an event. rejected: triage said no (so we never pay to tag it
   * twice). rule: it confirmed a recurring or annual rule. undated or past:
   * dropped before any model call.
   */
  r: "kept" | "rejected" | "rule" | "undated" | "past";
  /** listing title, for reading the file by eye */
  t?: string;
}

export interface SeenFile {
  items: Record<string, SeenEntry>;
}

export const SEEN_FILE = path.join(DATA_DIR, "seen.json");
// Listings stay in the inbox for 45 days, so remember them a little longer.
export const SEEN_DAYS = 60;

export function loadSeen(): SeenFile {
  const f = readJson<SeenFile>(SEEN_FILE, { items: {} });
  return { items: f.items ?? {} };
}

export function pruneSeen(seen: SeenFile, today: string): SeenFile {
  const cutoff = new Date(`${today}T00:00:00Z`).getTime() - SEEN_DAYS * 86_400_000;
  const items: Record<string, SeenEntry> = {};
  for (const [id, entry] of Object.entries(seen.items)) {
    if (new Date(`${entry.date}T00:00:00Z`).getTime() >= cutoff) items[id] = entry;
  }
  return { items };
}

// ---- hidden.json -----------------------------------------------------------

export interface HiddenFile {
  ids: string[];
  urls: string[];
}

export const HIDDEN_FILE = path.join(DATA_DIR, "hidden.json");

export function loadHidden(): HiddenFile {
  const f = readJson<Partial<HiddenFile>>(HIDDEN_FILE, {});
  return { ids: f.ids ?? [], urls: f.urls ?? [] };
}

// ---- feeds-health.json -----------------------------------------------------

export interface FeedHealth {
  id: string;
  name: string;
  url: string;
  ok: boolean;
  status: number;
  error?: string;
  itemCount: number;
  newestItem: string | null;
  /** hours between the newest and oldest item in one fetch */
  spanHours: number | null;
  /** true when the feed turns over faster than the collector polls it */
  tooFast: boolean;
  itemsPerDay7d: number;
  consecutiveFailures: number;
  disabled: boolean;
  disabledReason?: string;
}

export interface FeedsHealthFile {
  checkedAt: string;
  feeds: FeedHealth[];
}

export const FEEDS_HEALTH_FILE = path.join(DATA_DIR, "feeds-health.json");

export function loadFeedsHealth(): FeedsHealthFile | null {
  return readJson<FeedsHealthFile | null>(FEEDS_HEALTH_FILE, null);
}
