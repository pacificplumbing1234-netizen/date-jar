/**
 * npm run area:briefs -- livermore food --part "Livermore" --target 30
 * npm run area:briefs -- livermore tasting --target 30
 * npm run area:briefs -- livermore outdoors --target 30
 * npm run area:briefs -- livermore culture --target 25
 * npm run area:briefs -- livermore calendar --target 15
 *     [--index "https://visit.example.org/dining, https://downtown.example.org/eat"]
 *
 * Writes a research brief, ready to hand to a researcher (a person or an agent), to
 * .cache/briefs/<area>/<slice>.md: the shared rules (docs/briefs/rules.md) with the slice's own
 * assignment (docs/briefs/<slice>.md), filled in with the area's name, towns, square and today's
 * date, and the names it must not add again (already in the catalog, or already left out in
 * dropped.json). The templates are where each city's lessons go, so the next city starts better.
 */
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "../lib/areas";
import { pacificToday, readAreaData } from "../lib/area-data";

const args = process.argv.slice(2);
const [id, slice] = args.filter((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
const opt = (name: string) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : undefined;
};
const SLICES = ["food", "tasting", "outdoors", "culture", "calendar"];
if (!id || !slice || !SLICES.includes(slice)) {
  console.error(`npm run area:briefs -- <area> <${SLICES.join(" | ")}> [--part "Town, Town"] [--target N] [--index "url, url"]`);
  process.exit(1);
}
if (slice === "food" && !opt("part")) {
  console.error('food is split by towns: --part "Livermore" (one brief per two or three towns keeps each researcher thorough)');
  process.exit(1);
}

const root = process.cwd();
const data = readAreaData(id);
const today = pacificToday();
const template = fs.readFileSync(path.join(root, "docs", "briefs", `${slice}.md`), "utf8");
const header = /<!-- slice: \w+ \| title: (.+?) \| file: (.+?) -->/.exec(template);
if (!header) throw new Error(`docs/briefs/${slice}.md has no header line`);
const part = opt("part") ?? "";
const partId = part.toLowerCase().split(/[,\s]+/).filter(Boolean).join("-");
const fill = (s: string) =>
  s
    .replaceAll("{{PART}}", part)
    .replaceAll("{{PART_ID}}", partId)
    .replaceAll("{{AREA}}", data.area.name)
    .replaceAll("{{AREA_ID}}", id)
    .replaceAll("{{TODAY}}", today);
const title = fill(header[1]);
const file = fill(header[2]);
const assignment = fill(template.replace(header[0], "").trim())
  .replaceAll("{{FILE}}", file)
  .replaceAll("{{TARGET}}", opt("target") ?? "25")
  .replaceAll("{{INDEX}}", opt("index") ?? "the area's visitor bureau and downtown associations (to find candidates), then its independent press and the national guides (to choose among them).");

// Names already in the area, and names already weighed and left out.
const have = [...data.spots.map((s) => `${s.name} (${s.city})`), ...data.recurring.map((r) => `${r.name} (${r.city})`), ...data.annual.map((r) => `${r.name} (${r.city})`)];
const left = data.dropped.map((d) => `${d.name} (${d.city}): ${d.reason}`);
const keepOut = [
  have.length ? `In the catalog: ${have.join("; ")}.` : "Nothing yet.",
  left.length ? `\nLooked at and left out: ${left.join("; ")}.` : "",
].join("");
const towns = [...new Set(data.spots.map((s) => s.city))].join(", ") || data.area.covers;

const rules = fs.readFileSync(path.join(root, "docs", "briefs", "rules.md"), "utf8");
const brief = rules
  .replaceAll("{{SLICE_TITLE}}", title)
  .replaceAll("{{AREA}}", data.area.name)
  .replaceAll("{{AREA_ID}}", id)
  .replaceAll("{{COVERS}}", data.area.covers)
  .replaceAll("{{SQUARE}}", data.area.start.label)
  .replaceAll("{{TODAY}}", today)
  .replaceAll("{{TOWNS}}", towns)
  .replaceAll("{{REPO}}", root.replace(/\\/g, "/"))
  .replaceAll("{{SCRATCH}}", path.join(path.dirname(DATA_DIR), ".cache", "research", id, slice + (partId ? `-${partId}` : "")).replace(/\\/g, "/"))
  .replaceAll("{{FILE}}", file)
  .replace("{{KEEP_OUT}}", keepOut)
  .replace("{{ASSIGNMENT}}", assignment);
const out = path.join(path.dirname(DATA_DIR), ".cache", "briefs", id, `${slice}${partId ? `-${partId}` : ""}.md`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, brief);
const left2 = (brief.match(/\{\{[A-Z_]+\}\}/g) ?? []).join(", ");
console.log(`[briefs] ${path.relative(root, out).replace(/\\/g, "/")} (${brief.split("\n").length} lines)${left2 ? `; unfilled: ${left2}` : ""}`);
