// Triage and tag in one pass (PLAN.md section 7): Claude Haiku decides whether a
// listing is date-worthy and fills in what code could not read from the title.
import pLimit from "p-limit";
import { z } from "zod";
import { SETTINGS, VIBES, type Kind } from "../lib/schema";
import { callStructured, cleanCopy, describeError, isAuthError, LlmError, loadPrompt } from "./llm";

export const TAG_BATCH = 25;

export interface TagInput {
  id: string;
  title: string;
  dates: string[];
  price: string;
  categories: string[];
  description: string;
}

function schemaFor(kindIds: [string, ...string[]]) {
  return z.object({
    items: z.array(
      z.object({
        id: z.string(),
        keep: z.boolean(),
        dateScore: z.number(),
        reject: z.string(),
        kind: z.enum(kindIds),
        summary: z.string(),
        whyFun: z.string(),
        setting: z.enum(SETTINGS),
        vibes: z.array(z.enum(VIBES)),
        startTime: z.string().nullable(),
        endTime: z.string().nullable(),
        venue: z.string().nullable(),
        city: z.string().nullable(),
        neighborhood: z.string().nullable(),
        priceStated: z.enum(["free", "paid", "unknown"]),
        rsvpRequired: z.boolean(),
        minutes: z.number().nullable(),
      }),
    ),
  });
}

export type Tagged = z.infer<ReturnType<typeof schemaFor>>["items"][number];

export interface TagCounts {
  input: number;
  batches: number;
  failedBatches: number;
  skipped: number;
  tagged: number;
  kept: number;
}

const clock = (s: string | null): string | null => (s && /^([01]\d|2[0-3]):[0-5]\d$/.test(s.trim()) ? s.trim() : null);
const words = (s: string, max: number) => cleanCopy(s).split(/\s+/).slice(0, max).join(" ");
const nameOrNull = (s: string | null): string | null => {
  const t = s ? cleanCopy(s) : "";
  return t && !/^(null|none|n\/a|unknown|tbd)$/i.test(t) ? t : null;
};

async function tagBatch(system: string, schema: ReturnType<typeof schemaFor>, batch: TagInput[]): Promise<Tagged[]> {
  let result: z.infer<typeof schema>;
  try {
    result = await callStructured({
      system,
      user: `Evaluate these ${batch.length} listings.\n\n${JSON.stringify(batch, null, 1)}`,
      schema,
      maxTokens: 16000,
    });
  } catch (err) {
    // Thinking counts toward max_tokens: a batch that ran out gets halved and retried. The SDK
    // reports a reply cut off mid-answer as a JSON parse failure, before the stop reason can be read.
    const message = err instanceof Error ? err.message : String(err);
    const tooBig = err instanceof LlmError && /max_tokens|too large/.test(message);
    const cutOff = /parse structured output|Unexpected end of JSON|Unterminated string/i.test(message);
    if ((tooBig || cutOff) && batch.length > 1) {
      const mid = Math.ceil(batch.length / 2);
      return [...(await tagBatch(system, schema, batch.slice(0, mid))), ...(await tagBatch(system, schema, batch.slice(mid)))];
    }
    throw err;
  }
  const known = new Set(batch.map((b) => b.id));
  const answered = new Set<string>();
  const out: Tagged[] = [];
  for (const r of result.items) {
    if (!known.has(r.id) || answered.has(r.id)) continue; // ignore invented or repeated ids
    answered.add(r.id);
    const dateScore = Math.max(0, Math.min(10, Math.round(r.dateScore)));
    out.push({
      ...r,
      dateScore,
      keep: r.keep && dateScore >= 6,
      reject: words(r.reject, 12),
      summary: words(r.summary, 20),
      whyFun: words(r.whyFun, 10),
      vibes: [...new Set(r.vibes)].slice(0, 3),
      startTime: clock(r.startTime),
      endTime: clock(r.endTime),
      venue: nameOrNull(r.venue),
      city: nameOrNull(r.city),
      neighborhood: nameOrNull(r.neighborhood),
      minutes: r.minutes && r.minutes >= 15 && r.minutes <= 720 ? Math.round(r.minutes) : null,
    });
  }
  if (out.length < batch.length * 0.8) throw new Error(`only ${out.length} of ${batch.length} listings answered`);
  return out;
}

export async function tagListings(
  items: TagInput[],
  kinds: Kind[],
  log: (msg: string) => void,
  /** where the couple lives and what counts as too far, said the way the area says it ("the East Bay", "the Bay Area") */
  where: { home: string; region: string } = { home: "the East Bay", region: "the Bay Area" },
): Promise<{ results: Map<string, Tagged>; counts: TagCounts }> {
  // Events can be any kind that is not a home date.
  const eligible = kinds.filter((k) => k.source !== "template");
  const kindIds = eligible.map((k) => k.id) as [string, ...string[]];
  const system = `${loadPrompt("tag").replaceAll("{{home}}", where.home).replaceAll("{{region}}", where.region)}\n\nKinds:\n${eligible.map((k) => `- ${k.id}: ${k.name}. ${k.blurb}`).join("\n")}`;
  const schema = schemaFor(kindIds);

  const batches: TagInput[][] = [];
  for (let i = 0; i < items.length; i += TAG_BATCH) batches.push(items.slice(i, i + TAG_BATCH));
  const counts: TagCounts = { input: items.length, batches: batches.length, failedBatches: 0, skipped: 0, tagged: 0, kept: 0 };

  const limit = pLimit(3);
  const settled = await Promise.all(
    batches.map((batch, index) =>
      limit(async () => {
        for (let attempt = 1; attempt <= 2; attempt++) {
          try {
            return await tagBatch(system, schema, batch);
          } catch (err) {
            if (isAuthError(err)) throw err; // no point retrying without a working key
            log(`tag batch ${index + 1}/${batches.length} attempt ${attempt} failed: ${describeError(err)}`);
          }
        }
        counts.failedBatches++;
        counts.skipped += batch.length;
        return [] as Tagged[];
      }),
    ),
  );

  const results = new Map(settled.flat().map((t) => [t.id, t]));
  counts.tagged = results.size;
  counts.kept = [...results.values()].filter((t) => t.keep).length;
  return { results, counts };
}
