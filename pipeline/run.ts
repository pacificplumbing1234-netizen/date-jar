/**
 * npm run pipeline              the daily run: inbox to each area's events.json
 * npm run pipeline -- --dry     same, but write nothing (safe to repeat)
 *
 * load new inbox items
 *   -> take the date from the source (a calendar entry), or parse the title in code: date prefix, price suffix, brackets
 *   -> drop anything undated or already past
 *   -> listings that match a recurring or annual rule confirm that rule's date
 *   -> group repeats of one event (same cleaned title) into one event with occurrences
 *   -> Haiku triage and tag (needs ANTHROPIC_API_KEY; without it listings wait in the inbox)
 *   -> locate (zone)
 *   -> prune past occurrences and anything in hidden.json
 *   -> read each new event's own page for a time or price the feed left out
 *   -> write data/areas/<id>/events.json and report/YYYY-MM-DD.json for each area, and data/seen.json
 */
import { said } from "../lib/area";
import { AREA_FILES, areaFile, listAreas } from "../lib/areas";
import { loadCatalog } from "../lib/catalog";
import { describe as describePages, enrichEvents, knownPlaces, loadPages, PAGES_FILE, type PageLog } from "./enrich";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import {
  AnnualSchema,
  EventsFileSchema,
  KindSchema,
  PlaceSchema,
  RecurringSchema,
  VenueSchema,
  type Area,
  type DatedEvent,
} from "../lib/schema";
import { recurringOccursOn } from "../lib/picker/candidates";
import { addDays, pacificToDate, parseClock } from "../lib/picker/time";
import { jaccard, titleTokens } from "./dedupe";
import { describeError, getUsage, MODEL } from "./llm";
import { locateListing } from "./locate";
import { parseListingTitle, plainPunctuation, titleKey, type ParsedPrice } from "./parse-title";
import { servesArea, sourceById } from "./sources";
import {
  DATA_DIR,
  loadHidden,
  loadInbox,
  loadSeen,
  pacificDate,
  pruneInbox,
  pruneSeen,
  readJson,
  SEEN_FILE,
  writeJson,
  type InboxItem,
  type SeenEntry,
  type SeenFile,
} from "./store";
import { tagListings, type TagInput } from "./tag";

try {
  process.loadEnvFile(".env.local");
} catch {
  // No local env file: keys come from the environment (GitHub Actions secrets).
}

const DRY = process.argv.includes("--dry");
/** How far ahead an event may be and still be kept. */
const HORIZON_DAYS = 120;
/** Two titles this alike are the same event listed twice. */
const SAME_EVENT = 0.85;

/** A data file that has to be there. */
function load<T extends z.ZodType>(file: string, schema: T): z.infer<T> {
  return schema.parse(JSON.parse(fs.readFileSync(file, "utf8")));
}

/** An area's own file. A new area may not have it yet, which reads as empty. */
function loadOr<T extends z.ZodType>(file: string, schema: T, fallback: z.infer<T>): z.infer<T> {
  return fs.existsSync(file) ? load(file, schema) : fallback;
}

interface Listing {
  item: InboxItem;
  date: string;
  title: string;
  price: ParsedPrice | null;
  hints: string[];
  /** clock times the source itself gave (a calendar entry); null when it gave none */
  startMin: number | null;
  endMin: number | null;
}

interface Group {
  key: string;
  id: string;
  /** The id this event would have had before ids named their area; events stored under it still match. */
  legacyId: string;
  title: string;
  listings: Listing[];
}

const hashId = (s: string) => `ev-${createHash("sha1").update(s).digest("hex").slice(0, 10)}`;

function hasCredentials(): boolean {
  return (
    Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE) ||
    fs.existsSync(path.join(os.homedir(), ".config", "anthropic"))
  );
}

/**
 * One area's daily run: its feeds' new listings become its events. The inbox, the seen list and
 * the log of pages read are one each for every area, so they are handed in and written once at the
 * end. Returns the entries of the page log this area's events still need.
 */
async function runArea(area: Area, shared: { now: Date; today: string; seen: SeenFile; pages: PageLog; inbox: InboxItem[] }): Promise<PageLog> {
  const { now, today, seen } = shared;
  const warnings: string[] = [];
  const log = (msg: string) => console.log(`[pipeline:${area.id}] ${msg}`);
  const warn = (msg: string) => {
    warnings.push(msg);
    console.warn(`[pipeline:${area.id}] WARNING: ${msg}`);
  };
  const horizon = addDays(today, HORIZON_DAYS);
  const report: Record<string, unknown> = { date: today, area: area.id, startedAt: now.toISOString(), dry: DRY, model: MODEL };
  const eventsFile = areaFile(area.id, AREA_FILES.events);

  const kinds = load(path.join(DATA_DIR, "kinds.json"), z.array(KindSchema)).filter((k) => !k.areas || k.areas.includes(area.id));
  // Listings are placed among this area's zones and venues and its neighbors' (a feed that serves
  // two areas names places in both), so an event is never left unplaced for want of a zone next door.
  const nearby = [area.id, ...area.neighbors.filter((n) => n !== area.id)];
  const places = nearby.flatMap((id) => loadOr(areaFile(id, AREA_FILES.places), z.array(PlaceSchema), []));
  const venues = nearby.flatMap((id) => loadOr(areaFile(id, AREA_FILES.venues), z.array(VenueSchema), []));
  const recurring = loadOr(areaFile(area.id, AREA_FILES.recurring), z.array(RecurringSchema), []);
  const annual = loadOr(areaFile(area.id, AREA_FILES.annual), z.array(AnnualSchema), []);
  const hidden = loadHidden();
  const existing = readJson<{ events: DatedEvent[] }>(eventsFile, { events: [] }).events ?? [];
  // Each area keeps its own record of what it has read, because a feed can serve two areas and each
  // decides for itself (the front door's keys stay as they were, so its history carries on).
  const seenKey = (id: string) => (area.default ? id : `${area.id}|${id}`);
  const mark = (id: string, r: SeenEntry["r"], t: string) => {
    seen.items[seenKey(id)] = { date: today, r, t: t.slice(0, 90) };
  };

  // 1. New inbox items from this area's event sources.
  const inbox = shared.inbox.filter((i) => {
    const src = sourceById(i.sourceId);
    return src !== undefined && servesArea(src, area.id) && src.use === "events" && !seen.items[seenKey(i.id)];
  });
  // An area with nothing listed and nothing new has nothing to do (a draft with no feeds yet).
  if (inbox.length === 0 && existing.length === 0) return {};
  const counts = { inbox: inbox.length, undated: 0, past: 0, tooFar: 0, hidden: 0, confirmedRules: 0, listings: 0 };

  // 2. Parse in code, drop what has no usable date.
  const listings: Listing[] = [];
  for (const item of inbox) {
    const src = sourceById(item.sourceId);
    // A calendar entry carries its own date, time and place. Funcheap carries them in the title.
    const parsed = item.event
      ? {
          date: item.event.date,
          title: plainPunctuation(item.title),
          price: null,
          hints: [...new Set([item.event.location, src?.place?.venue, src?.place?.city].filter((h): h is string => Boolean(h)))],
        }
      : parseListingTitle(item.title);
    if (hidden.ids.includes(item.id) || hidden.urls.includes(item.url)) {
      counts.hidden++;
      mark(item.id, "rejected", item.title);
    } else if (!parsed.date || !parsed.title) {
      counts.undated++;
      mark(item.id, "undated", item.title);
    } else if (parsed.date < today) {
      counts.past++;
      mark(item.id, "past", item.title);
    } else if (parsed.date > horizon) {
      counts.tooFar++; // left unseen: it will be picked up once it is closer, if still in the inbox
    } else {
      listings.push({
        item,
        date: parsed.date,
        title: parsed.title,
        price: parsed.price,
        hints: parsed.hints,
        startMin: item.event?.startMin ?? null,
        endMin: item.event?.endMin ?? null,
      });
    }
  }

  // 3. A listing that matches a hand-made rule confirms that rule's date instead
  //    of becoming a second copy of the same thing.
  const rules = [...recurring, ...annual];
  const confirmed: string[] = [];
  const free: Listing[] = [];
  for (const l of listings) {
    const hay = ` ${titleKey(l.title)} `;
    const named = rules.filter((r) => hay.includes(` ${titleKey(r.confirmPattern)} `));
    // Two rules can share a name (a tour on second Thursdays and third Saturdays): the one that runs that day is meant.
    const rule = named.find((r) => "pattern" in r && recurringOccursOn(r, l.date)) ?? named[0];
    if (!rule) {
      free.push(l);
      continue;
    }
    const dates = new Set(rule.confirmedDates ?? []);
    if (!dates.has(l.date)) {
      dates.add(l.date);
      confirmed.push(`${rule.id} ${l.date}`);
    }
    rule.confirmedDates = [...dates].filter((d) => d >= today).sort();
    // The listing states a price the rule did not have: take the fact from the source.
    if (rule.cost.free === null && l.price) {
      rule.cost = { ...rule.cost, free: l.price.free, minPerPerson: l.price.minPerPerson, maxPerPerson: l.price.maxPerPerson, note: l.price.note ?? null };
    }
    rule.lastConfirmed = today;
    counts.confirmedRules++;
    mark(l.item.id, "rule", l.item.title);
  }
  for (const r of rules) if (r.confirmedDates) r.confirmedDates = r.confirmedDates.filter((d) => d >= today);
  counts.listings = free.length;

  // 4. Group per-date listings of one event.
  const groups: Group[] = [];
  for (const l of free) {
    const key = titleKey(l.title);
    const tokens = titleTokens(l.title);
    const hit = groups.find((g) => g.key === key || jaccard(tokens, titleTokens(g.title)) >= SAME_EVENT);
    if (hit) hit.listings.push(l);
    // Ids are unique across all areas, and a title alone is not ("Trivia Night" is on in Oakland
    // and in Chico), so an event's id names its area. The front door's area keeps the plain form
    // its events were stored under.
    else groups.push({ key, id: hashId(area.default ? key : `${area.id}|${key}`), legacyId: hashId(key), title: l.title, listings: [l] });
  }

  // 5. Groups that are already events just gain occurrences; the rest need tagging.
  const byId = new Map(existing.map((e) => [e.id, e]));
  for (const g of groups) if (!byId.has(g.id) && byId.has(g.legacyId)) g.id = g.legacyId;
  const fresh = groups.filter((g) => !byId.has(g.id));
  const occurrencesFor = (g: Group, startTime: string | null, endTime: string | null) => {
    const start = parseClock(startTime);
    const end = parseClock(endTime);
    const seen = new Set<string>();
    const out: { start: string; end?: string }[] = [];
    for (const l of g.listings) {
      // The source's own clock time wins over anything read out of the text.
      const s = l.startMin ?? start;
      const e = l.startMin !== null ? l.endMin : end;
      const key = `${l.date}|${s ?? "none"}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        // Midnight with no end means "the listing gave no time".
        start: pacificToDate(l.date, s ?? 0).toISOString(),
        ...(s !== null && e !== null ? { end: pacificToDate(e > s ? l.date : addDays(l.date, 1), e).toISOString() } : {}),
      });
    }
    return out.sort((a, b) => a.start.localeCompare(b.start));
  };
  for (const g of groups) {
    const ev = byId.get(g.id);
    if (!ev) continue;
    const first = ev.occurrences[0];
    const known = new Set(ev.occurrences.map((o) => pacificDate(new Date(o.start))));
    const startClock = first ? new Date(first.start) : null;
    for (const l of g.listings) {
      if (!known.has(l.date)) {
        // Reuse the clock time the event already has.
        const template = occurrencesFor({ ...g, listings: [l] }, null, null)[0];
        if (startClock && first && l.startMin === null) {
          const minutes = Math.round((startClock.getTime() - pacificToDate(pacificDate(startClock), 0).getTime()) / 60_000);
          template.start = pacificToDate(l.date, minutes).toISOString();
        }
        ev.occurrences.push(template);
        known.add(l.date);
      }
      mark(l.item.id, "kept", l.item.title);
    }
    ev.occurrences.sort((a, b) => a.start.localeCompare(b.start));
  }

  // 6. Triage and tag.
  const kept: DatedEvent[] = [];
  const rejected: { title: string; why: string; score: number }[] = [];
  if (fresh.length === 0) {
    log("nothing new to tag");
  } else if (!hasCredentials()) {
    warn(`ANTHROPIC_API_KEY is not set, so ${fresh.length} new event(s) are waiting in the inbox untagged. Add it as a GitHub Actions secret.`);
    report.waitingForKey = fresh.length;
  } else {
    const inputs: TagInput[] = fresh.map((g) => {
      const l = g.listings[0];
      return {
        id: g.id,
        title: [g.title, ...l.hints.map((h) => `(${h})`)].join(" "),
        dates: [...new Set(g.listings.map((x) => x.date))].sort(),
        price: l.price ? (l.price.free ? "FREE" : `$${l.price.minPerPerson}${l.price.maxPerPerson && l.price.maxPerPerson !== l.price.minPerPerson ? ` to $${l.price.maxPerPerson}` : ""}`) : "not stated",
        categories: l.item.rssCategories.filter((c) => !/select one|sponsored|top pick|annual event|in person/i.test(c)),
        description: plainPunctuation(g.listings.map((x) => x.item.description).sort((a, b) => b.length - a.length)[0] ?? ""),
      };
    });
    try {
      const { results, counts: tagCounts } = await tagListings(inputs, kinds, log, { home: said(area).name, region: said(area).wide });
      report.tag = tagCounts;
      if (tagCounts.failedBatches > 0) warn(`${tagCounts.failedBatches} tag batch(es) were skipped and will be retried tomorrow`);
      for (const g of fresh) {
        const t = results.get(g.id);
        if (!t) continue; // batch failed: stays unseen, tried again next run
        if (!t.keep) {
          rejected.push({ title: g.title, why: t.reject || "below the bar", score: t.dateScore });
          for (const l of g.listings) mark(l.item.id, "rejected", l.item.title);
          continue;
        }
        // The organizer's own listing speaks for the event; among equals, the earliest date.
        const originality = (x: Listing) => sourceById(x.item.sourceId)?.originality ?? 1;
        const l = [...g.listings].sort((a, b) => originality(b) - originality(a) || a.date.localeCompare(b.date))[0];
        const price = g.listings.find((x) => x.price)?.price ?? null;
        const home = sourceById(l.item.sourceId)?.place;
        // The address the source gave settles the city. A one-place source knows where it is.
        const where = locateListing(
          [l.item.rssCategories.join(" | "), l.hints.join(" | "), g.title, [t.venue, t.neighborhood, t.city].filter(Boolean).join(" | "), l.item.description],
          l.item.event?.location,
          home,
          venues,
          places,
        );
        kept.push({
          id: g.id,
          kind: t.kind,
          title: g.title,
          occurrences: occurrencesFor(g, t.startTime, t.endTime),
          venue: where.venue ?? t.venue ?? home?.venue ?? null,
          city: t.city ?? home?.city ?? null,
          neighborhood: t.neighborhood,
          zone: where.zone,
          cost: price
            ? { free: price.free, minPerPerson: price.minPerPerson, maxPerPerson: price.maxPerPerson, note: price.note }
            : { free: t.priceStated === "free", minPerPerson: null, maxPerPerson: null, note: null }, // an unknown price is said once, on the card
          rsvpRequired: t.rsvpRequired,
          setting: t.setting,
          vibes: t.vibes,
          minutes: t.minutes,
          dateScore: Math.max(6, t.dateScore),
          summary: t.summary || g.title,
          url: l.item.url,
          source: l.item.sourceId,
          // The tagger never sees this label (it is filtered from its categories above), but the card should.
          sponsored: g.listings.some((x) => x.item.rssCategories.some((c) => /\bsponsored\b/i.test(c))),
          firstSeen: today,
        });
        for (const x of g.listings) mark(x.item.id, "kept", x.item.title);
      }
    } catch (err) {
      warn(`tagging failed, new events wait for the next run: ${describeError(err)}`);
    }
  }

  // 7. Merge, prune the past and anything hidden.
  const nowIso = now.toISOString();
  const todayStart = pacificToDate(today, 0).toISOString();
  const events = [...existing, ...kept]
    .filter((e) => !hidden.ids.includes(e.id) && !hidden.urls.includes(e.url))
    .map((e) => ({ ...e, occurrences: e.occurrences.filter((o) => (o.end ?? o.start) >= (o.end ? nowIso : todayStart)) }))
    .filter((e) => e.occurrences.length > 0)
    .sort((a, b) => a.occurrences[0].start.localeCompare(b.occurrences[0].start));
  // 8. What the feeds left out, from each event's own page (pipeline/enrich.ts): time, price, venue and
  // address, and whether it is still on. robots.txt first. If this step fails, the events still go out as they are.
  let listed = events;
  // Until this area's events have been through the page reader, their entries in the log stand as they are.
  // A page read for its date when it was collected counts as the event's first look, so the page
  // reader only ever adds the one look allowed just before the date.
  for (const e of kept) {
    if (shared.pages[e.id] || sourceById(e.source)?.dates !== "page") continue;
    shared.pages[e.id] = { at: today, result: "read", time: e.occurrences.some((o) => Boolean(o.end)), price: false, looks: 1 };
  }
  let pageLog: PageLog = Object.fromEntries(events.flatMap((e) => (shared.pages[e.id] ? [[e.id, shared.pages[e.id]]] : [])));
  if (!DRY) {
    try {
      const got = await enrichEvents(events, shared.pages, now, log, { places, known: knownPlaces(loadCatalog(area.id).spots, venues), box: area.box });
      listed = got.events;
      pageLog = got.pages;
      Object.assign(report, { pages: got.counts });
      log(describePages(got.counts));
    } catch (err) {
      warn(`reading event pages failed, times and prices wait for the next run: ${describeError(err)}`);
    }
  }
  const checked = EventsFileSchema.parse({ generatedAt: nowIso, events: listed });

  const in14 = pacificToDate(addDays(today, 14), 0).toISOString();
  const next14 = checked.events.filter((e) => e.occurrences.some((o) => o.start < in14)).length;
  if (area.status === "open" && next14 < 25) warn(`only ${next14} date-worthy events in the next 14 days (target 25). If this lasts three days, add sources before loosening the bar.`);

  const usage = getUsage();
  Object.assign(report, {
    counts,
    newEvents: kept.map((e) => `${e.dateScore} [${e.kind}] ${e.title} (${e.zone})`),
    rejected: rejected.sort((a, b) => b.score - a.score).map((r) => `${r.score} ${r.title}: ${r.why}`),
    confirmedRules: confirmed,
    unknownZones: kept.filter((e) => e.zone === "unknown").map((e) => e.title),
    totals: { events: checked.events.length, next14Days: next14 },
    usage,
    warnings,
    finishedAt: new Date().toISOString(),
  });
  log(`inbox ${counts.inbox}: ${counts.undated} undated, ${counts.past} past, ${counts.confirmedRules} confirmed a rule, ${fresh.length} new event(s), ${kept.length} kept, ${rejected.length} rejected`);
  log(`events.json: ${checked.events.length} events, ${next14} in the next 14 days. Model cost so far about ${usage.estimatedCostUsd}`);
  for (const e of kept) log(`kept ${e.dateScore} [${e.kind}] ${e.title} (${e.zone})`);
  for (const r of rejected.slice(0, 30)) log(`rejected ${r.score} ${r.title}: ${r.why}`);

  if (DRY) {
    log("dry run: nothing written");
    return pageLog;
  }
  writeJson(eventsFile, checked);
  if (fs.existsSync(areaFile(area.id, AREA_FILES.recurring))) writeJson(areaFile(area.id, AREA_FILES.recurring), recurring);
  if (fs.existsSync(areaFile(area.id, AREA_FILES.annual))) writeJson(areaFile(area.id, AREA_FILES.annual), annual);
  writeJson(areaFile(area.id, path.join("report", `${today}.json`)), report);
  return pageLog;
}

async function main() {
  const now = new Date();
  const today = pacificDate(now);
  const seen = loadSeen();
  const pages = loadPages();
  const inbox = loadInbox();
  const keptPages: PageLog = {};
  for (const area of listAreas()) {
    // One area failing (a bad file, a feed gone strange) must not cost the others their run.
    // Each area marks listings as seen on its own copy, kept only if its run finishes: a listing marked
    // "kept" by a run that then failed to write its events would never be looked at again.
    const marks: SeenFile = { items: { ...seen.items } };
    try {
      Object.assign(keptPages, await runArea(area, { now, today, seen: marks, pages, inbox }));
      seen.items = marks.items;
    } catch (err) {
      failed.push(area.id);
      console.error(`[pipeline:${area.id}] FAILED: ${describeError(err)}`);
      // What its events had in the page log is kept, so nothing is asked for twice because of it.
      for (const e of readJson<{ events: DatedEvent[] }>(areaFile(area.id, AREA_FILES.events), { events: [] }).events ?? []) {
        if (pages[e.id]) keptPages[e.id] = pages[e.id];
      }
    }
  }
  if (!DRY) {
    writeJson(PAGES_FILE, keptPages);
    writeJson(SEEN_FILE, pruneSeen(seen, today));
    const removed = pruneInbox(today);
    if (removed > 0) console.log(`[pipeline] removed ${removed} old inbox file(s)`);
  }
  if (failed.length > 0) throw new Error(`${failed.length} area(s) failed: ${failed.join(", ")}`);
}

const failed: string[] = [];

main().catch((err) => {
  console.error(`[pipeline] FAILED: ${describeError(err)}`);
  process.exit(1);
});
