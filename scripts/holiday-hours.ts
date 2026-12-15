/**
 * npm run hours:holidays -- petaluma [--recorded]
 *
 * Opens the page each place's hours came from and lists the ones that speak of a holiday (closed on
 * Christmas Day, an early close on December 24, a winter break) while the entry records no closure.
 * The fact check found the same slip in the East Bay and again in Petaluma (December 2026), and a
 * closed door on December 25 is a ruined night. Run it in mid November and again in mid December,
 * and on a new area before it opens.
 *
 * With --recorded it reads the other half instead: places that do record a closure, to catch the day
 * that was missed beside it (New Year's Day next to Christmas, a 2 pm close on December 24). San
 * Francisco's second fact check found three of those (2026-12-15).
 *
 * It only points: a person reads each line and writes `hours.closed`. Many lines are about something
 * else (a visitor center, last year's notice), so check the weekday against the date. The same manners
 * as links:check: robots.txt first (our own name and Claude-User), one request at a time to any one site.
 */
import fs from "node:fs";
import { readArea, spotFiles } from "../lib/areas";
import type { Spot } from "../lib/schema";
import { fetchText } from "../pipeline/fetch";
import { parseRobots, robotsAllow } from "../pipeline/robots";

const id = process.argv.slice(2).find((a) => !a.startsWith("-"));
const RECORDED = process.argv.includes("--recorded");
if (!id) {
  console.error("say which area: npm run hours:holidays -- <area id>");
  process.exit(1);
}
readArea(id);

const HOLIDAY = /.{0,100}(christmas|dec(?:ember|\.)?\s*(?:24|25|31)\b|12\/(?:24|25|31)|new year'?s|jan(?:uary|\.)?\s*1\b|holiday (?:hours|closure|schedule)|winter break).{0,140}/gi;
/** A holiday named near a word about opening, not a Christmas menu or a hike on New Year's Day. */
const ABOUT_HOURS = /\bclos(?:ed|ing|es)\b|holiday hours|special hours|modified hours|winter break|\d\s*(?:am|pm|a\.m|p\.m)\b/i;

const textOf = (html: string) =>
  html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&#8217;|&rsquo;|\u2019/g, "'")
    .replace(/\s+/g, " ");

async function main() {
  const places = spotFiles(id!)
    .flatMap((f) => JSON.parse(fs.readFileSync(f, "utf8")) as Spot[])
    .filter((s) => s.hours?.week && Boolean(s.hours.closed?.length) === RECORDED && s.status === "active");
  const bySite = new Map<string, { s: Spot; url: string }[]>();
  for (const s of places) {
    const url = s.hours?.source ?? s.url;
    const host = new URL(url).host;
    bySite.set(host, [...(bySite.get(host) ?? []), { s, url }]);
  }
  let found = 0;
  const sites = [...bySite.entries()];
  const worker = async () => {
    for (let next = sites.shift(); next; next = sites.shift()) {
      const [host, list] = next;
      const robots = await fetchText(`https://${host}/robots.txt`, { timeoutMs: 12_000 });
      const groups = robots.ok ? parseRobots(robots.text) : [];
      const read = new Map<string, string[]>();
      for (const { s, url } of list) {
        if (!robotsAllow(groups, url) || !robotsAllow(groups, url, "Claude-User")) continue;
        if (!read.has(url)) {
          if (read.size) await new Promise((r) => setTimeout(r, 1000));
          const page = await fetchText(url, { timeoutMs: 15_000 });
          read.set(url, page.ok ? [...textOf(page.text).matchAll(HOLIDAY)].map((m) => m[0].trim()).filter((t) => ABOUT_HOURS.test(t)).slice(0, RECORDED ? 6 : 3) : []);
        }
        const lines = read.get(url)!;
        if (!lines.length) continue;
        found++;
        console.log(`\n${s.id}  ${url}${s.hours?.closed?.length ? `\n  closed: ${s.hours.closed.map((c) => (c.from === c.to ? c.from : `${c.from} to ${c.to}`)).join(", ")}` : ""}${s.hours?.note ? `\n  our note: ${s.hours.note}` : ""}\n${lines.map((l) => `  > ${l}`).join("\n")}`);
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  console.log(`\n[holidays] ${places.length} place(s) in ${id} have hours and ${RECORDED ? "a closure" : "no closure"} recorded; ${found} page(s) to read above`);
}

void main();
