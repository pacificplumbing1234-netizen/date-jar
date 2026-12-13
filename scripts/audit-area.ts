/**
 * npm run area:audit -- livermore          the quality report for one area
 * npm run area:audit -- livermore --all    and every finding, not only the first ones
 *
 * Completeness, sources, reach, price and cuisine spread, the week ahead evening by evening, the
 * calendar, the measurements kept in quality.json, then the gates and what a person should look at
 * (lib/audit.ts). Writes the headline to the area's quality.json. Reads nothing from the network.
 */
import { areaIds } from "../lib/areas";
import { auditArea } from "../lib/audit";
import { pacificToday, readAreaData, recordQuality } from "../lib/area-data";

const args = process.argv.slice(2);
const all = args.includes("--all");
const ids = args.filter((a) => !a.startsWith("-"));
const today = pacificToday();

for (const id of ids.length ? ids : areaIds()) {
  const data = readAreaData(id);
  const a = auditArea({ ...data, today });
  const share = (h: number, of: number) => `${h} of ${of} (${of ? Math.round((h / of) * 100) : 100}%)`;
  const c = a.completeness;
  console.log(`\n=== ${id} (${data.area.status}), ${today}`);
  console.log(`places ${a.counts.places}: food and drink ${a.counts.food}, outdoors ${a.counts.outdoors}, other ${a.counts.other}. Calendar ${a.counts.rules}, dated events ${a.counts.events}, feeds ${a.counts.feeds}. Looked at and left out: ${a.counts.dropped}`);
  console.log(`\ncompleteness`);
  console.log(`  hours ${share(c.hours.have, c.hours.of)} · price ${share(c.price.have, c.price.of)} · address ${share(c.address.have, c.address.of)} · tip ${share(c.tips.have, c.tips.of)}`);
  console.log(`  cuisine ${share(c.cuisine.have, c.cuisine.of)} · hikes with miles ${share(c.trail.have, c.trail.of)} · views that say what is seen ${share(c.view.have, c.view.of)}`);
  console.log(`\nwhere food and drink was found: press or a guide ${a.sources.tiers.press}, a directory ${a.sources.tiers.directory}, its own site ${a.sources.tiers["own site"]}, other ${a.sources.tiers.other} (of ${a.sources.of})`);
  console.log(`  press: ${a.sources.top.map(([h, n]) => `${h} ${n}`).join(" · ") || "none listed in area.json"}`);
  console.log(`\nreach from ${data.area.start.label}: within 30 min ${a.reach.within30}, within an hour ${a.reach.within60}, further ${a.reach.beyond60.length}`);
  console.log(`price (food): ${Object.entries(a.priceTiers).map(([k, n]) => `${k} ${n}`).join(" · ")}`);
  console.log(`cuisine families: ${a.cuisines.families} · ${a.cuisines.top.map(([k, n]) => `${k} ${n}`).join(" · ")}`);
  console.log(`\nthe week ahead, within 30 min           dinners  evening  daytime outdoors`);
  for (const w of a.week) console.log(`  ${(w.day + " " + w.ymd.slice(5)).padEnd(38)} ${String(w.dinner).padStart(5)}  ${String(w.evening).padStart(7)}  ${String(w.daytimeOutdoors).padStart(8)}`);
  console.log(`\ncalendar: ${a.calendar.recurringActive} repeating (${a.calendar.recurringPaused} paused), ${a.calendar.annualDated} annual with dates (${a.calendar.annualWaiting} waiting), ${a.calendar.events14} dated events in the next 14 days`);
  console.log(`\ngates`);
  for (const g of a.gates) console.log(`  ${g.pass ? "pass" : "FAIL"}  ${g.name}: ${g.detail}`);
  const fix = a.findings.filter((f) => f.level === "fix");
  const look = a.findings.filter((f) => f.level === "look");
  console.log(`\nto fix ${fix.length}, to look at ${look.length}`);
  for (const f of [...fix, ...look].slice(0, all ? undefined : 25)) console.log(`  ${f.level === "fix" ? "FIX " : "look"}  ${f.id}: ${f.what}`);
  if (!all && fix.length + look.length > 25) console.log(`  ... and ${fix.length + look.length - 25} more (--all)`);
  recordQuality(id, { audit: { checked: today, gatesPassed: a.gates.filter((g) => g.pass).length, gates: a.gates.length, findings: a.findings.length } });
}
