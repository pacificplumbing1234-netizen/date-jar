// Server side only: one area's own files, read as they are, for the scripts that measure an area
// (audit, fact check, briefs). Unlike lib/catalog.ts it takes no neighbors and drops nothing:
// a measurement has to see the file as it stands.
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { AREA_FILES, DATA_DIR, areaFile, feedsFor, readArea, readSources, shown, spotFiles } from "./areas";
import {
  AnnualSchema,
  DroppedSchema,
  EventsFileSchema,
  KindSchema,
  QualityFileSchema,
  RecurringSchema,
  SpotSchema,
  type Annual,
  type Area,
  type DatedEvent,
  type Dropped,
  type Kind,
  type QualityFile,
  type Recurring,
  type Spot,
} from "./schema";

export interface AreaData {
  area: Area;
  kinds: Kind[];
  spots: (Spot & { file: string })[];
  recurring: Recurring[];
  annual: Annual[];
  events: DatedEvent[];
  feeds: ReturnType<typeof readSources>;
  dropped: Dropped[];
  quality: QualityFile;
}

function load<T extends z.ZodType>(file: string, schema: T, fallback: z.infer<T>): z.infer<T> {
  if (!fs.existsSync(file)) return fallback;
  const parsed = schema.safeParse(JSON.parse(fs.readFileSync(file, "utf8")));
  if (!parsed.success) throw new Error(`${shown(file)} does not match its schema:\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

export function readAreaData(id: string): AreaData {
  const area = readArea(id);
  const kinds = load(path.join(DATA_DIR, "kinds.json"), z.array(KindSchema), []).filter((k) => !k.areas || k.areas.includes(id));
  return {
    area,
    kinds,
    spots: spotFiles(id).flatMap((f) => load(f, z.array(SpotSchema), []).map((s) => ({ ...s, file: shown(f) }))),
    recurring: load(areaFile(id, AREA_FILES.recurring), z.array(RecurringSchema), []),
    annual: load(areaFile(id, AREA_FILES.annual), z.array(AnnualSchema), []),
    events: load(areaFile(id, AREA_FILES.events), EventsFileSchema, { generatedAt: null, events: [] }).events,
    feeds: feedsFor(id),
    dropped: load(areaFile(id, AREA_FILES.dropped), z.array(DroppedSchema), []),
    quality: load(areaFile(id, AREA_FILES.quality), QualityFileSchema, {}),
  };
}

/** Merge one measurement into the area's quality.json, keeping the others. */
export function recordQuality(id: string, part: Partial<QualityFile>): void {
  const file = areaFile(id, AREA_FILES.quality);
  const now = load(file, QualityFileSchema, {});
  fs.writeFileSync(file, JSON.stringify(QualityFileSchema.parse({ ...now, ...part }), null, 2) + "\n");
}

export function pacificToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
