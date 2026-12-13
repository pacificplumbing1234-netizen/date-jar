/**
 * npm run collect
 *
 * Runs every two hours (.github/workflows/collect.yml). Fetches the event feeds
 * and files anything new under data/inbox/YYYY-MM-DD.json. No model calls: the
 * Funcheap feed only carries ten items and they arrive in bursts, so catching
 * them often is the whole game, and it has to stay free.
 *
 * Calendar exports change slowly and can be large, so they are read twice a
 * day (the runs at 00:07 and 12:07 UTC), on a manual run, or with --all.
 * robots.txt is read before every fetch.
 */
import pLimit from "p-limit";
import { fetchText } from "./fetch";
import { parseIcs } from "./ics";
import { parseFeed, type RawItem } from "./normalize";
import { allowedByRobots } from "./robots";
import { SOURCES } from "./sources";
import { factsFromHtml, pageDates } from "./pagefacts";
import { appendInbox, loadInbox, loadSeen, pacificDate, type InboxItem } from "./store";

const STALE_RETRY_MS = 5 * 86_400_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const PAGE_GAP_MS = 1100;

/**
 * For a feed that lists events by name and link only: read each item's own page once, the first
 * time it is seen, for the days it is on (pageDates). robots.txt first; one request a second to the
 * site; at most `cap` pages a run (the rest wait). An item whose page gives no date is still filed,
 * without one, so the daily run marks it seen and it is never read again.
 */
async function datesFromPages(items: RawItem[], known: Set<string>, cap: number): Promise<RawItem[]> {
  const today = pacificDate(new Date());
  const out: RawItem[] = [];
  let read = 0;
  for (const item of items) {
    const already = [...known].some((k) => k === item.id || k.startsWith(`${item.id}:`));
    if (already || read >= cap) continue;
    if (!(await allowedByRobots(item.url))) continue;
    if (read > 0) await sleep(PAGE_GAP_MS);
    read++;
    const res = await fetchText(item.url, { timeoutMs: 15_000, maxBytes: 1_500_000, accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5" });
    if (!res.ok) continue; // tried again next run
    // Every coming day, however far off: the daily run leaves a far one in the inbox, unseen, until it
    // is near enough, so a show months away is not lost and its page is not read again for it.
    const days = pageDates(res.text).filter((d) => d.date >= today).slice(0, 6);
    const place = factsFromHtml(res.text).place;
    const location = place ? [place.venue, place.address].filter(Boolean).join(", ") || null : null;
    if (days.length === 0) {
      out.push({ ...item, pageRead: true }); // no date on its page: filed so it is not read again
      continue;
    }
    for (const d of days) out.push({ ...item, id: `${item.id}:${d.date}`, pageRead: true, event: { date: d.date, startMin: d.startMin, endMin: d.endMin, location } });
  }
  return out;
}

async function main() {
  const now = new Date();
  const date = pacificDate(now);
  // Openings sources (the two newsrooms) join at milestone 8; their main feeds
  // are mostly news, so they are not collected until something reads them.
  const calendarsDue = process.argv.includes("--all") || process.env.GITHUB_EVENT_NAME === "workflow_dispatch" || now.getUTCHours() % 12 < 2;
  const sources = SOURCES.filter((s) => s.enabled && s.use === "events" && (s.format !== "ics" || calendarsDue));
  const known = new Set([...loadInbox().map((i) => i.id), ...Object.keys(loadSeen().items)]);

  const limit = pLimit(4);
  const fresh: InboxItem[] = [];
  let failures = 0;
  await Promise.all(
    sources.map((source) =>
      limit(async () => {
        if (!(await allowedByRobots(source.url))) {
          // Not a failure and not something to retry another way: the site said no.
          console.warn(`[collect] ${source.id} skipped: its robots.txt does not allow this feed`);
          return;
        }
        const res = await fetchText(source.url, source.format === "ics" ? { timeoutMs: 20_000, accept: "text/calendar, */*;q=0.5" } : {});
        if (!res.ok) {
          failures++;
          console.warn(`[collect] ${source.id} failed: ${res.error}`);
          return;
        }
        let items: RawItem[];
        try {
          items = source.format === "ics" ? parseIcs(res.text, source, date) : await parseFeed(res.text, source);
          // Busy feeds now and then serve a stale cached copy: ask once more
          // with a dated query string and keep whichever copy is newer.
          const newest = (list: RawItem[]) =>
            list.reduce((max, i) => Math.max(max, i.publishedAt ? Date.parse(i.publishedAt) : 0), 0);
          if (source.format !== "ics" && items.length > 0 && now.getTime() - newest(items) > STALE_RETRY_MS) {
            const again = await fetchText(`${source.url}${source.url.includes("?") ? "&" : "?"}t=${date}`);
            if (again.ok) {
              const retry = await parseFeed(again.text, source).catch(() => [] as RawItem[]);
              if (newest(retry) > newest(items)) items = retry;
            }
          }
        } catch (err) {
          failures++;
          console.warn(`[collect] ${source.id} did not parse: ${(err as Error).message.slice(0, 100)}`);
          return;
        }
        if (source.dates === "page") items = await datesFromPages(items, known, source.maxItems ?? 25);
        const added = items.filter((i) => !known.has(i.id));
        for (const i of added) {
          known.add(i.id);
          fresh.push({ ...i, fetchedAt: now.toISOString() });
        }
        const times = items.map((i) => (i.publishedAt ? Date.parse(i.publishedAt) : NaN)).filter(Number.isFinite);
        const span = times.length > 1 ? ((Math.max(...times) - Math.min(...times)) / 3_600_000).toFixed(1) : "?";
        console.log(`[collect] ${source.id}: ${items.length} items spanning ${span}h, ${added.length} new`);
      }),
    ),
  );

  if (fresh.length > 0) appendInbox(date, fresh);
  console.log(`[collect] ${fresh.length} new item(s) filed under data/inbox/${date}.json`);
  // Fail loudly only when every feed failed, so a blip does not page anyone.
  if (failures > 0 && failures === sources.length) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
