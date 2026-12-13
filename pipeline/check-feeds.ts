/**
 * npm run feeds:check
 * Fetches every source of every area, records health in data/feeds-health.json, prints a table.
 * A feed is marked disabled when it fails twice in a row or has nothing newer
 * than 14 days. The pipeline skips disabled feeds; a later passing check
 * re-enables them automatically.
 */
import pLimit from "p-limit";
import { fetchText } from "./fetch";
import { parseIcs } from "./ics";
import { parseFeed } from "./normalize";
import { allowedByRobots } from "./robots";
import { SOURCES, type Source } from "./sources";
import {
  FEEDS_HEALTH_FILE,
  loadFeedsHealth,
  pacificDate,
  writeJson,
  type FeedHealth,
  type FeedsHealthFile,
} from "./store";

const STALE_DAYS = 14;
const COLLECT_INTERVAL_HOURS = 2;

async function checkOne(source: Source, previous?: FeedHealth): Promise<FeedHealth> {
  const base: FeedHealth = {
    id: source.id,
    name: source.name,
    url: source.url,
    ok: false,
    status: 0,
    itemCount: 0,
    newestItem: null,
    spanHours: null,
    tooFast: false,
    itemsPerDay7d: 0,
    consecutiveFailures: previous?.consecutiveFailures ?? 0,
    disabled: false,
  };

  if (!(await allowedByRobots(source.url))) {
    base.error = "robots.txt does not allow this feed";
    base.consecutiveFailures += 1;
    base.disabled = true;
    base.disabledReason = "robots.txt does not allow it";
    return base;
  }
  const calendar = source.format === "ics";
  const res = await fetchText(source.url, calendar ? { timeoutMs: 20_000, accept: "text/calendar, */*;q=0.5" } : {});
  base.status = res.status;
  if (!res.ok) {
    base.error = res.error;
  } else {
    try {
      const items = calendar ? parseIcs(res.text, source, pacificDate()) : await parseFeed(res.text, source);
      base.itemCount = items.length;
      const dated = items.filter((i) => i.publishedAt).map((i) => new Date(i.publishedAt!).getTime());
      if (dated.length) {
        base.newestItem = new Date(Math.max(...dated)).toISOString();
        // How much time one fetch covers. A feed whose newest items span less than
        // the collector interval can lose items between polls (PLAN.md milestone 5).
        base.spanHours = Math.round(((Math.max(...dated) - Math.min(...dated)) / 3_600_000) * 10) / 10;
        base.tooFast = dated.length >= 10 && base.spanHours < COLLECT_INTERVAL_HOURS;
        const weekAgo = Date.now() - 7 * 86_400_000;
        base.itemsPerDay7d = Math.round((dated.filter((t) => t >= weekAgo).length / 7) * 10) / 10;
      }
      base.ok = items.length > 0;
      // A calendar is alive when it has something coming up: its entries are dated ahead, not behind.
      if (calendar && base.ok) base.newestItem = new Date().toISOString();
      if (!base.ok) base.error = calendar ? "parsed, but nothing coming up" : "parsed, but no items";
    } catch (err) {
      base.error = `parse error: ${(err as Error).message.slice(0, 80)}`;
    }
  }

  base.consecutiveFailures = base.ok ? 0 : base.consecutiveFailures + 1;
  const stale =
    base.ok &&
    base.newestItem !== null &&
    Date.now() - new Date(base.newestItem).getTime() > STALE_DAYS * 86_400_000;

  if (base.consecutiveFailures >= 2) {
    base.disabled = true;
    base.disabledReason = "failed twice in a row";
  } else if (stale) {
    base.disabled = true;
    base.disabledReason = `nothing newer than ${STALE_DAYS} days`;
  }
  return base;
}

async function main() {
  const previous = loadFeedsHealth();
  const prevById = new Map((previous?.feeds ?? []).map((f) => [f.id, f]));
  const limit = pLimit(8);
  const feeds = await Promise.all(
    // Sources switched off in their area's sources.json are not contacted at all.
    SOURCES.filter((s) => s.enabled).map((s) => limit(() => checkOne(s, prevById.get(s.id)))),
  );

  const file: FeedsHealthFile = { checkedAt: new Date().toISOString(), feeds };
  writeJson(FEEDS_HEALTH_FILE, file);

  console.table(
    feeds.map((f) => ({
      source: f.id,
      area: SOURCES.find((s) => s.id === f.id)?.area ?? "-",
      http: f.status || "-",
      ok: f.ok ? "yes" : "NO",
      items: f.itemCount,
      newest: f.newestItem ? f.newestItem.slice(0, 10) : "-",
      "span (h)": f.spanHours ?? "-",
      "too fast": f.tooFast ? "YES" : "",
      "per day (7d)": f.itemsPerDay7d,
      state: f.disabled
          ? `disabled: ${f.disabledReason}`
          : f.ok
            ? "live"
            : `failing (${f.consecutiveFailures}x): ${f.error ?? ""}`,
    })),
  );
  const live = feeds.filter((f) => f.ok && !f.disabled).length;
  const off = SOURCES.length - feeds.length;
  console.log(`${live} of ${feeds.length} feeds live (${off} switched off in sources.json). Wrote data/feeds-health.json`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
