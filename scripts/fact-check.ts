/**
 * npm run area:factcheck -- livermore sample [--n 51] [--seed 7]   pick the sample, write the checker's brief
 * npm run area:factcheck -- livermore sample --more 51              a fresh round after fixes, none drawn before
 * npm run area:factcheck -- livermore score                         read the checker's answers, measure, record
 *
 * The independent check (docs/new-area.md, step 8). A random sample of an area's places and calendar
 * entries, spread across its files, is written out with every fact the catalog states about each
 * one. A second pass that did not write those entries (a person, or an agent given only the brief)
 * opens each official page and marks every fact confirmed, wrong (with the page's own words) or not
 * stated, and says whether the place is still open. `score` counts the answers, puts a 95% upper
 * bound on the error rate (Wilson), lists every wrong fact for fixing, and records the result in the
 * area's quality.json, where the audit's gate reads it.
 *
 * Why a sample: checking 40 entries well says more about 200 than checking all 200 in a hurry, and
 * it can be repeated every time an area is filled or refreshed. Files go to .cache/factcheck/<area>/.
 */
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { DATA_DIR } from "../lib/areas";
import { pacificToday, readAreaData, recordQuality } from "../lib/area-data";
import { exactUpper } from "../lib/audit";
import { trailLine } from "../lib/format";
import type { Annual, Recurring, Spot } from "../lib/schema";

const [id, mode, ...rest] = process.argv.slice(2);
if (!id || (mode !== "sample" && mode !== "score")) {
  console.error("npm run area:factcheck -- <area> sample [--n 40] [--seed 7]   or   npm run area:factcheck -- <area> score");
  process.exit(1);
}
const opt = (name: string, fallback: number) => {
  const at = rest.indexOf(`--${name}`);
  const v = at >= 0 ? Number(rest[at + 1]) : fallback;
  if (!Number.isFinite(v)) throw new Error(`--${name} needs a number`);
  return v;
};
const DIR = path.join(path.dirname(DATA_DIR), ".cache", "factcheck", id);
const SAMPLE = path.join(DIR, "sample.json");

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const ORD = { 1: "first", 2: "second", 3: "third", 4: "fourth", [-1]: "last" } as Record<number, string>;

/** The week's hours as a person would read them off a door: "Mon closed; Tue to Fri 11:00 to 21:00; ...". */
function hoursText(h: NonNullable<Spot["hours"]>): string {
  const day = (spans: [string, string][]) => (spans.length === 0 ? "closed" : spans.map(([o, c]) => `${o} to ${c}`).join(" and "));
  const parts: string[] = [];
  for (let i = 0; i < 7; ) {
    const text = day(h.week[i]);
    let j = i;
    while (j + 1 < 7 && day(h.week[j + 1]) === text) j++;
    parts.push(`${i === j ? DAY[i] : `${DAY[i]} to ${DAY[j]}`} ${text}`);
    i = j + 1;
  }
  return parts.join("; ") + (h.closed?.length ? `; closed ${h.closed.map((c) => (c.from === c.to ? c.from : `${c.from} to ${c.to}`)).join(", ")}` : "") + (h.until ? ` (until ${h.until})` : "");
}

const money = (c: Spot["costForTwo"]) => (c === "free" ? "free" : c ? `$${c[0]} to $${c[1]} for two` : null);

/** Every fact the catalog states about an entry, as claims a checker can confirm or not. */
function claimsFor(e: { kind: "spot"; s: Spot } | { kind: "recurring"; r: Recurring } | { kind: "annual"; r: Annual }, kindName: (id: string) => string = (k) => k): Record<string, string> {
  const out: Record<string, string> = {};
  if (e.kind === "spot") {
    const s = e.s;
    out.what = `${s.name}, in ${s.city}: ${s.cuisine ? `${s.cuisine} ` : ""}(${s.kinds.map(kindName).join(", ")})`;
    if (s.address) out.address = `${s.address}, ${s.city}`;
    if (s.hours) out.hours = hoursText(s.hours);
    const price = money(s.costForTwo);
    if (price) out.price = price;
    if (s.bookingNeeded) out.booking = "a reservation or ticket is needed";
    const trail = trailLine(s.trail);
    if (trail && s.trail && (s.trail.miles || s.trail.climbFt || s.trail.shape)) out.trail = trail;
    if (s.opened) out.opened = `opened ${s.opened}`;
    if (s.tips) out.tip = s.tips;
    return out;
  }
  const r = e.r;
  out.what = `${r.name}${r.venue ? ` at ${r.venue}` : ""}, ${r.city}`;
  if (r.address) out.address = `${r.address}, ${r.city}`;
  if (e.kind === "recurring") {
    const rule = e.r as Recurring;
    const when = rule.pattern.type === "weekly" ? `every ${DAY[rule.pattern.weekday]}` : `the ${ORD[rule.pattern.nth]} ${DAY[rule.pattern.weekday]} of the month`;
    out.schedule = `${when}${rule.startTime ? `, ${rule.startTime}${rule.endTime ? ` to ${rule.endTime}` : ""}` : ""}${rule.seasonStart ? `, from ${rule.seasonStart} to ${rule.seasonEnd} (month-day)` : ""}${rule.monthsOff.length ? `, not in months ${rule.monthsOff.join(", ")}` : ""}`;
  } else {
    const a = e.r as Annual;
    if (a.nextDates) out.dates = `${a.nextDates.start}${a.nextDates.end ? ` to ${a.nextDates.end}` : ""}${a.dailyStart ? `, ${a.dailyStart}${a.dailyEnd ? ` to ${a.dailyEnd}` : ""}` : ""}`;
  }
  if (r.cost.free === true) out.price = "free";
  else if (r.cost.minPerPerson != null) out.price = `$${r.cost.minPerPerson}${r.cost.maxPerPerson && r.cost.maxPerPerson !== r.cost.minPerPerson ? ` to $${r.cost.maxPerPerson}` : ""} a person`;
  return out;
}

/** A steady random source (mulberry32), so a sample can be drawn again. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type SampleEntry = { id: string; file: string; name: string; url: string; also?: string; claims: Record<string, string>; round?: number };
type SampleFile = { area: string; drawn: string; seed: number; rounds: number; entries: SampleEntry[] };

/** Each round's answers: result.json for the first, result-2.json for the second, and so on. */
const resultFile = (round: number) => path.join(DIR, round === 1 ? "result.json" : `result-${round}.json`);
const briefFile = (round: number) => path.join(DIR, round === 1 ? "brief.md" : `brief-${round}.md`);

function sample() {
  const data = readAreaData(id);
  const more = rest.includes("--more");
  const before: SampleFile | null = more && fs.existsSync(SAMPLE) ? (JSON.parse(fs.readFileSync(SAMPLE, "utf8")) as SampleFile) : null;
  if (more && !before) throw new Error("no earlier round: run sample first");
  const round = before ? (before.rounds ?? 1) + 1 : 1;
  const n = more ? opt("more", 51) : opt("n", 51);
  const seed = opt("seed", Number(pacificToday().replace(/-/g, "")) + round);
  const taken = new Set(before?.entries.map((e) => e.id) ?? []);
  const kindName = (k: string) => data.kinds.find((x) => x.id === k)?.name ?? k;
  const pool: SampleEntry[] = [
    ...data.spots.filter((s) => s.status === "active").map((s) => ({ id: s.id, file: s.file, name: s.name, url: s.url, also: [s.hours?.source, s.trail?.source].filter(Boolean).join(" and ") || undefined, claims: claimsFor({ kind: "spot", s }, kindName) })),
    ...data.recurring.filter((r) => r.status === "active").map((r) => ({ id: r.id, file: "recurring.json", name: r.name, url: r.url, claims: claimsFor({ kind: "recurring", r }) })),
    ...data.annual.filter((r) => r.status === "active" && r.nextDates).map((r) => ({ id: r.id, file: "annual.json", name: r.name, url: r.url, claims: claimsFor({ kind: "annual", r }) })),
  ].filter((e) => !taken.has(e.id));
  // Spread across files in proportion to their size, at least two from each, so no researcher's
  // slice goes unchecked; then random within each file.
  const random = rng(seed);
  const byFile = new Map<string, SampleEntry[]>();
  for (const e of pool) byFile.set(e.file, [...(byFile.get(e.file) ?? []), e]);
  const picked: SampleEntry[] = [];
  for (const [, list] of byFile) {
    const take = Math.min(list.length, Math.max(2, Math.round((list.length / pool.length) * n)));
    const shuffled = list.map((e) => ({ e, r: random() })).sort((a, b) => a.r - b.r).map((x) => x.e);
    picked.push(...shuffled.slice(0, take).map((e) => ({ ...e, round })));
  }
  fs.mkdirSync(DIR, { recursive: true });
  const file: SampleFile = { area: id, drawn: pacificToday(), seed, rounds: round, entries: [...(before?.entries ?? []), ...picked] };
  fs.writeFileSync(SAMPLE, JSON.stringify(file, null, 2) + "\n");
  const brief = fs.readFileSync(path.join(process.cwd(), "docs", "briefs", "factcheck.md"), "utf8");
  const listed = picked
    .map((e, i) => [`### ${i + 1}. ${e.name} (\`${e.id}\`)`, `Official page: ${e.url}${e.also ? `\nAlso from the same body: ${e.also}` : ""}`, ...Object.entries(e.claims).map(([k, v]) => `- **${k}**: ${v}`)].join("\n"))
    .join("\n\n");
  fs.writeFileSync(
    briefFile(round),
    brief
      .replaceAll("{{AREA}}", data.area.name)
      .replaceAll("{{AREA_ID}}", id)
      .replaceAll("{{TODAY}}", pacificToday())
      .replaceAll("{{RESULT}}", resultFile(round).replace(/\\/g, "/"))
      .replaceAll("{{COUNT}}", String(picked.length))
      .replace("{{ENTRIES}}", listed),
  );
  const claims = picked.reduce((k, e) => k + Object.keys(e.claims).length, 0);
  console.log(`[factcheck] round ${round}: ${picked.length} entries, ${claims} claims, from ${byFile.size} files (seed ${seed})`);
  console.log(`[factcheck] brief for the checker: ${path.relative(process.cwd(), briefFile(round)).replace(/\\/g, "/")}`);
}

const Verdict = z.object({ verdict: z.enum(["confirmed", "wrong", "not-stated"]), correct: z.string().nullish(), quote: z.string().nullish() });
const ResultSchema = z.array(z.object({ id: z.string(), open: z.enum(["yes", "closed", "unclear"]), page: z.enum(["read", "refused", "gone"]).optional(), claims: z.record(z.string(), Verdict) }));

function score() {
  if (!fs.existsSync(SAMPLE)) throw new Error("run sample first");
  const drawn = JSON.parse(fs.readFileSync(SAMPLE, "utf8")) as SampleFile;
  drawn.rounds ??= 1; // a sample drawn before rounds existed
  const asked = new Map(drawn.entries.map((e) => [e.id, e]));
  // Each round is judged on its own: after a round with mistakes, the list is fixed and a fresh round
  // decides (acceptance sampling with rework). Earlier rounds are printed for the record.
  const rounds = Array.from({ length: drawn.rounds }, (_, i) => i + 1).filter((r) => fs.existsSync(resultFile(r)));
  if (rounds.length === 0) throw new Error(`no answers yet: the checker writes ${path.relative(process.cwd(), resultFile(1))}`);
  const latest = rounds[rounds.length - 1];
  for (const r of rounds.slice(0, -1)) {
    const earlier = ResultSchema.parse(JSON.parse(fs.readFileSync(resultFile(r), "utf8")));
    const wrongOnes = earlier.filter((x) => x.open === "closed" || Object.values(x.claims).some((v) => v.verdict === "wrong")).length;
    console.log(`[factcheck] round ${r} (for the record): ${earlier.length} entries, ${wrongOnes} wrong`);
  }
  const answers = ResultSchema.parse(JSON.parse(fs.readFileSync(resultFile(latest), "utf8")));
  const inRound = new Set(drawn.entries.filter((e) => (e.round ?? 1) === latest).map((e) => e.id));
  let claims = 0;
  let confirmed = 0;
  let wrong = 0;
  let notStated = 0;
  let wrongEntries = 0;
  const byClaim = new Map<string, { ok: number; bad: number; none: number }>();
  const fixes: string[] = [];
  const unsupported: string[] = [];
  const closed: string[] = [];
  const seen = new Set<string>();
  for (const r of answers) {
    const e = asked.get(r.id);
    if (!e || seen.has(r.id)) continue;
    seen.add(r.id);
    let bad = r.open === "closed";
    if (r.open === "closed") closed.push(r.id);
    if (r.page === "gone") {
      bad = true;
      fixes.push(`${r.id}: its official page is gone`);
    }
    for (const [k, v] of Object.entries(r.claims)) {
      if (!(k in e.claims)) continue;
      // The tip is our own words: checked for being supported, but silence on the page is no error.
      if (k === "tip" && v.verdict === "not-stated") continue;
      const b = byClaim.get(k) ?? { ok: 0, bad: 0, none: 0 };
      claims++;
      if (v.verdict === "confirmed") {
        confirmed++;
        b.ok++;
      } else if (v.verdict === "wrong") {
        wrong++;
        b.bad++;
        bad = true;
        fixes.push(`${r.id} ${k}: we say "${e.claims[k]}"; the page says ${v.correct ? `"${v.correct}"` : "otherwise"}${v.quote ? ` ("${v.quote.slice(0, 140)}")` : ""}`);
      } else {
        notStated++;
        b.none++;
        if (r.page !== "refused") unsupported.push(`${r.id} ${k}: "${e.claims[k]}" is not on the page the checker read`);
      }
      byClaim.set(k, b);
    }
    if (bad) wrongEntries++;
  }
  const entries = seen.size;
  const missing = drawn.entries.filter((e) => inRound.has(e.id) && !seen.has(e.id)).map((e) => e.id);
  const upper = exactUpper(wrongEntries, entries);
  console.log(`[factcheck] round ${latest}: ${entries} entries answered${missing.length ? `; not answered yet: ${missing.join(", ")}` : ""}`);
  console.log(`[factcheck] ${wrongEntries} wrong entries (${closed.length} closed); ${claims} facts: ${confirmed} confirmed, ${wrong} wrong, ${notStated} not stated on the page`);
  console.log(`[factcheck] wrong entries under ${(upper * 100).toFixed(1)}% with 95% confidence`);
  for (const [k, b] of [...byClaim.entries()].sort()) console.log(`  ${k.padEnd(9)} ${b.ok} confirmed, ${b.bad} wrong, ${b.none} not stated`);
  if (fixes.length) console.log(`\nto fix (and look for the same mistake across the list):\n` + fixes.map((x) => `  - ${x}`).join("\n"));
  if (unsupported.length) console.log(`\nnot backed by the page read (find it elsewhere on the site, or take it out):\n` + unsupported.map((x) => `  - ${x}`).join("\n"));
  recordQuality(id, { factCheck: { checked: pacificToday(), entries, claims, confirmed, wrong, notStated, wrongEntries, closed, errorUpper95: Number(upper.toFixed(4)) } });
}

if (mode === "sample") sample();
else score();
