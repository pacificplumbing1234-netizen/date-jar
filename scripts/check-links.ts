/**
 * npm run links:check -- livermore            every place and rule of one area
 * npm run links:check -- livermore --file spots/outdoors.json
 *
 * Opens the official page of each place and rule once and says which did not answer, so a
 * place whose site has gone is caught before anyone is sent there. Run it after filling an
 * area, and now and then afterwards: a dead site is often a closed business.
 *
 * Polite by the same rules as the feeds: robots.txt first, one request a second to any one
 * site, our own User-Agent, and a refusal is recorded, never worked around. It reads the
 * first part of each page only, to see that the place's name is on it. The result goes to the
 * area's quality.json, where the audit reads it.
 */
import fs from "node:fs";
import pLimit from "p-limit";
import { AREA_FILES, areaFile, readArea, shown, spotFiles } from "../lib/areas";
import { pacificToday, recordQuality } from "../lib/area-data";
import { fetchText } from "../pipeline/fetch";
import { allowedByRobots } from "../pipeline/robots";

type Row = { id: string; name: string; url: string; status?: string };

const args = process.argv.slice(2);
const id = args.find((a, i) => !a.startsWith("-") && args[i - 1] !== "--file");
const only = args.includes("--file") ? args[args.indexOf("--file") + 1] : null;
if (!id) {
  console.error("say which area: npm run links:check -- <area id>");
  process.exit(1);
}
readArea(id);

const files = [...spotFiles(id), areaFile(id, AREA_FILES.recurring), areaFile(id, AREA_FILES.annual)]
  .filter((f) => fs.existsSync(f))
  .filter((f) => !only || shown(f).endsWith(only));
const rows = files.flatMap((f) => (JSON.parse(fs.readFileSync(f, "utf8")) as Row[]).map((r) => ({ ...r, file: shown(f) }))).filter((r) => r.status !== "closed");

/** The words of a name that should turn up on its own page ("Brushy Peak Loop (Brushy Peak Regional Preserve)" gives brushy, peak, regional, preserve...). */
const words = (name: string) =>
  [...new Set(name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").split(" "))].filter((w) => w.length > 3 && !["restaurant", "cafe", "kitchen", "trail", "loop", "park", "from", "with", "the"].includes(w));

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const lastAsked = new Map<string, Promise<void>>();

async function check(row: Row & { file: string }): Promise<{ row: Row & { file: string }; verdict: string }> {
  let host: string;
  try {
    host = new URL(row.url).host;
  } catch {
    return { row, verdict: "not a web address" };
  }
  // One request a second to any one site: each host's checks wait in line behind the last.
  const turn = (lastAsked.get(host) ?? Promise.resolve()).then(() => sleep(1100));
  lastAsked.set(host, turn);
  await turn;
  if (!(await allowedByRobots(row.url))) return { row, verdict: "robots.txt does not allow it (not opened)" };
  const res = await fetchText(row.url, { timeoutMs: 15_000, maxBytes: 400_000, accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5" });
  if (!res.ok) return { row, verdict: res.status === 403 || res.status === 429 || res.status === 406 ? `refused us (HTTP ${res.status})` : `DID NOT ANSWER (${res.error ?? res.status})` };
  // A PDF (a park's rules or trail map) answered, but its words are compressed inside it, so the
  // name test would call a good page dead. That it answered is all this check can say.
  if (/\.pdf($|\?)/i.test(row.url) || res.text.startsWith("%PDF")) return { row, verdict: "ok" };
  const text = res.text.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  // Some sites send an empty shell and draw every word with scripts (Ramble West in Chico): no text
  // at all is not a page taken over by someone else, which always says something (a domain for sale).
  const visible = text.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  if (visible.length < 200 && /<script/.test(text)) return { row, verdict: "ok" };
  const want = words(row.name);
  const found = want.filter((w) => text.includes(w));
  if (want.length > 0 && found.length === 0) return { row, verdict: "answered, but its name is nowhere on the page" };
  return { row, verdict: "ok" };
}

async function main() {
  console.log(`[links] ${rows.length} page(s) to open in ${files.length} file(s)`);
  const limit = pLimit(6);
  const results = await Promise.all(rows.map((r) => limit(() => check(r))));
  const tally: Record<string, number> = {};
  for (const { row, verdict } of results) {
    const key = verdict === "ok" ? "ok" : verdict.startsWith("refused") || verdict.startsWith("robots") ? "could not be opened by a script" : "needs a look";
    tally[key] = (tally[key] ?? 0) + 1;
    if (verdict !== "ok") console.log(`[links] ${row.file} ${row.id}: ${verdict}  ${row.url}`);
  }
  console.log(`[links] ${Object.entries(tally).map(([k, n]) => `${n} ${k}`).join(", ")}`);
  // The whole area was opened (not one file): keep the result beside its data, for the audit.
  if (!only) {
    const refused = results.filter((r) => /^refused|^robots/.test(r.verdict)).length;
    const dead = results.filter((r) => r.verdict !== "ok" && !/^refused|^robots/.test(r.verdict)).map((r) => r.row.id);
    recordQuality(id!, { links: { checked: pacificToday(), opened: results.length, ok: results.filter((r) => r.verdict === "ok").length, refused, dead } });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
