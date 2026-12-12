// npm test
// The shared jar's rules, against a store that lives in memory. No network, no
// database, and nobody's real plans: every date here is made up.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { DateEntry, PhotoRef } from "../picker/types";
import { applyOp, asksFirst, cleanEntry, cleanPhoto, cleanRitual, cleanSaved, emptyDoc, isPlan, MAX_PHOTOS, normalize, NOTE_LENGTH, photoIds, type JarDoc, type JarOp, type JarView, type SavedIdea } from "./doc";
import { buildFeed, buildPlanIcs, buildRitualIcs } from "./feed";
import { newsFrom } from "./useJar";
import { MAX_PHOTO_BYTES, memoryPhotos } from "./photos";
import { CODE_LENGTH, handle, handlePhoto, normalCode } from "./server";
import { memoryStore } from "./store";

let n = 0;
const opId = () => `op-${++n}`;

function entry(over: Partial<DateEntry> = {}): DateEntry {
  return {
    id: `spot-a:2026-12-19:${++n}`,
    date: "2026-12-19",
    createdAt: "2026-12-11T20:00:00.000Z",
    refType: "spot",
    refId: "spot-a",
    kindId: "live-music",
    group: "culture",
    title: "A made-up music room",
    where: "Oakland",
    startMin: 19 * 60 + 30,
    timeNote: null,
    url: "https://example.com/show",
    mapsUrl: "https://www.google.com/maps/search/?api=1&query=example",
    status: "planned",
    ...over,
  };
}

function docWith(members: string[], decide: JarDoc["decide"] = "either"): JarDoc {
  return { ...emptyDoc(), decide, members: members.map((id) => ({ id, keyHash: `hash-${id}`, name: id, joinedAt: "2026-12-11T00:00:00.000Z" })) };
}

const put = (e: DateEntry): JarOp => ({ id: opId(), t: "date.put", entry: e });

test("either of us: one lock-in is a plan for both", () => {
  const doc = applyOp(docWith(["a", "b"]), "a", put(entry()));
  assert.equal(doc.dates.length, 1);
  assert.equal(doc.dates[0].by, "a");
  assert.equal(doc.dates[0].ask, undefined);
  assert.ok(isPlan(doc.dates[0]));
});

test("we both say yes: it waits, and only the other one can answer", () => {
  const start = docWith(["a", "b"], "both");
  assert.ok(asksFirst(start));
  const e = entry();
  const asked = applyOp(start, "a", put(e));
  assert.equal(asked.dates[0].ask, "waiting");
  assert.ok(!isPlan(asked.dates[0]), "not a date until it is answered");

  // The one who asked cannot say yes for the other.
  const own = applyOp(asked, "a", { id: opId(), t: "date.answer", dateId: e.id, yes: true });
  assert.equal(own.dates[0].ask, "waiting");

  const yes = applyOp(asked, "b", { id: opId(), t: "date.answer", dateId: e.id, yes: true });
  assert.equal(yes.dates[0].ask, undefined);
  assert.equal(yes.dates[0].by, "a", "it stays the asker's idea");

  const no = applyOp(asked, "b", { id: opId(), t: "date.answer", dateId: e.id, yes: false });
  assert.equal(no.dates[0].ask, "declined");
  // A no is final: it cannot be flipped to a yes afterwards.
  assert.equal(applyOp(no, "b", { id: opId(), t: "date.answer", dateId: e.id, yes: true }).dates[0].ask, "declined");
  // And something that never became a plan cannot be rated.
  assert.equal(applyOp(no, "a", { id: opId(), t: "date.rate", dateId: e.id, rating: "again" }).dates[0].rating, undefined);
});

test("both say yes only asks when there are two of us", () => {
  const alone = docWith(["a"], "both");
  assert.ok(!asksFirst(alone));
  assert.equal(applyOp(alone, "a", put(entry())).dates[0].ask, undefined);
});

test("going back to either of us settles what was waiting", () => {
  const e = entry();
  const asked = applyOp(docWith(["a", "b"], "both"), "a", put(e));
  const eased = applyOp(asked, "b", { id: opId(), t: "decide", mode: "either" });
  assert.equal(eased.decide, "either");
  assert.equal(eased.dates[0].ask, undefined);
});

test("a retry changes nothing, and Undo puts a plan back as it was", () => {
  const e = entry();
  const op = put(e);
  const once = applyOp(docWith(["a", "b"]), "a", op);
  assert.equal(applyOp(once, "a", op), once, "the same operation twice is one operation");

  const gone = applyOp(once, "b", { id: opId(), t: "date.remove", dateId: e.id });
  assert.equal(gone.dates.length, 0);
  const back = applyOp(gone, "b", { id: opId(), t: "date.restore", dateId: e.id });
  assert.deepEqual(back.dates, once.dates);

  // Locking the same idea for the same day again replaces the first.
  const again = applyOp(once, "b", put(entry({ id: "spot-a:2026-12-19:again" })));
  assert.deepEqual(again.dates.map((d) => d.id), ["spot-a:2026-12-19:again"]);
});

test("what a phone sends is checked before it is kept", () => {
  assert.equal(cleanEntry(null), null);
  assert.equal(cleanEntry({ ...entry(), date: "tomorrow" }), null);
  assert.equal(cleanEntry({ ...entry(), group: "not-a-group" }), null);
  assert.equal(cleanEntry({ ...entry(), title: "x".repeat(500) }), null);
  const cleaned = cleanEntry({ ...entry(), url: "javascript:alert(1)", by: "someone-else", ask: "waiting", extra: "field" })!;
  assert.equal(cleaned.url, null, "only web links are kept");
  assert.equal(cleaned.by, undefined, "who it is by is decided by the server");
  assert.equal(cleaned.ask, undefined);
  assert.ok(!("extra" in cleaned));
});

// ---- the whole flow, as two phones would drive it -----------------------------------

async function call(store: ReturnType<typeof memoryStore>, body: Record<string, unknown>, ip = "1.1.1.1") {
  return handle(store, body, ip);
}

test("two phones link by code, share one list, and unlink", async () => {
  const store = memoryStore();
  const mine = entry({ id: "mine", refId: "spot-mine" });
  const made = await call(store, { action: "create", name: "Ash", dates: [mine], nevers: ["kind:bowling-arcade"] });
  assert.equal(made.status, 200);
  const a = { jarId: made.body.jarId as string, key: made.body.key as string };
  const aView = made.body.view as JarView;
  assert.equal(aView.members.length, 1);
  assert.equal(aView.dates[0].by, aView.me);
  assert.ok(!JSON.stringify(made.body.view).includes("keyHash"), "no key material in what a phone is sent");

  // Nothing without the key.
  assert.equal((await call(store, { action: "sync", jarId: a.jarId, key: "wrong", version: 0 })).status, 401);
  assert.equal((await call(store, { action: "invite", jarId: a.jarId, key: "wrong" })).status, 401);

  const invite = await call(store, { action: "invite", ...a });
  const code = invite.body.code as string;
  assert.equal(code.length, CODE_LENGTH);
  assert.match(code, /^[A-HJKMNP-Z2-9]+$/, "no letters that read as digits");
  assert.equal(normalCode(` ${code.slice(0, 3).toLowerCase()}-${code.slice(3)} `), code, "typed with a dash, a space or in lower case, it is the same code");

  assert.equal((await call(store, { action: "join", code: "ZZZZZ2" })).status, 404);

  const theirs = entry({ id: "theirs", refId: "spot-theirs", date: "2026-12-20" });
  const joined = await call(store, { action: "join", code, name: "Bo", dates: [theirs, { ...mine, id: "same-plan-other-id" }], nevers: ["spot-x"] }, "2.2.2.2");
  assert.equal(joined.status, 200);
  const b = { jarId: joined.body.jarId as string, key: joined.body.key as string };
  const bView = joined.body.view as JarView;
  assert.equal(b.jarId, a.jarId);
  assert.notEqual(b.key, a.key);
  assert.deepEqual(bView.members.map((m) => m.name), ["Ash", "Bo"]);
  assert.deepEqual(bView.dates.map((d) => d.id).sort(), ["mine", "theirs"], "both phones' dates, and the same plan only once");
  assert.deepEqual(bView.nevers.sort(), ["kind:bowling-arcade", "spot-x"]);

  // A code works once.
  assert.equal((await call(store, { action: "join", code }, "3.3.3.3")).status, 404);

  // Phone A sees the change only because its version is behind.
  const fresh = await call(store, { action: "sync", ...a, version: aView.version });
  assert.equal((fresh.body.view as JarView).members.length, 2);
  assert.deepEqual((await call(store, { action: "sync", ...a, version: bView.version })).body, { same: true });

  // B turns on "we both say yes", A asks, B answers.
  const set = await call(store, { action: "ops", ...b, ops: [{ id: "o1", t: "decide", mode: "both" }] });
  assert.equal((set.body.view as JarView).decide, "both");
  const idea = entry({ id: "idea", refId: "spot-idea", date: "2026-12-26" });
  const asked = await call(store, { action: "ops", ...a, ops: [{ id: "o2", t: "date.put", entry: idea }] });
  assert.equal((asked.body.view as JarView).dates.find((d) => d.id === "idea")?.ask, "waiting");
  const answered = await call(store, { action: "ops", ...b, ops: [{ id: "o3", t: "date.answer", dateId: "idea", yes: true }] });
  assert.equal((answered.body.view as JarView).dates.find((d) => d.id === "idea")?.ask, undefined);

  // The calendar has the plans, and nothing that is still only an idea.
  const waiting = entry({ id: "still-waiting", refId: "spot-wait", date: "2026-12-27", title: "Not agreed yet" });
  await call(store, { action: "ops", ...a, ops: [{ id: "o4", t: "date.put", entry: waiting }] });
  const feedToken = (answered.body.view as JarView).feed;
  const jar = await store.byFeed(feedToken);
  const ics = buildFeed(jar!.doc.dates, new Date("2026-12-11T20:00:00Z"));
  assert.match(ics, /SUMMARY:Date: A made-up music room/);
  assert.equal((ics.match(/BEGIN:VEVENT/g) ?? []).length, 3);
  assert.ok(!ics.includes("Not agreed yet"));
  assert.match(ics, /DTSTART:20261220T033000Z/, "7:30pm Pacific, said in UTC");
  assert.equal(await store.byFeed("not-a-token"), null);

  // A leaves: B still has the jar. B leaves: it is gone.
  assert.equal((await call(store, { action: "leave", ...a })).status, 200);
  assert.equal((await call(store, { action: "sync", ...a, version: 0 })).status, 401, "the phone that left is out");
  const left = await call(store, { action: "sync", ...b, version: 0 });
  assert.equal((left.body.view as JarView).members.length, 1);
  await call(store, { action: "leave", ...b });
  assert.equal(await store.get(b.jarId), null);
});

test("a new phone takes the place of the one that did not send the invite", async () => {
  const store = memoryStore();
  const made = await call(store, { action: "create", name: "Ash" });
  const a = { jarId: made.body.jarId as string, key: made.body.key as string };
  const first = await call(store, { action: "join", code: (await call(store, { action: "invite", ...a })).body.code, name: "Bo" });
  const old = { jarId: a.jarId, key: first.body.key as string };
  const second = await call(store, { action: "join", code: (await call(store, { action: "invite", ...a })).body.code, name: "Bo, new phone" });
  assert.deepEqual((second.body.view as JarView).members.map((m) => m.name), ["Ash", "Bo, new phone"]);
  assert.equal((await call(store, { action: "sync", ...old, version: 0 })).status, 401);
  assert.equal((await call(store, { action: "ops", ...old, ops: [{ id: "late", t: "decide", mode: "both" }] })).status, 401);
});

test("guessing at codes is slowed down", async () => {
  const store = memoryStore();
  const statuses: number[] = [];
  for (let i = 0; i < 14; i++) statuses.push((await call(store, { action: "join", code: "AAAAAA" }, "9.9.9.9")).status);
  assert.equal(statuses.filter((s) => s === 404).length, 12);
  assert.equal(statuses.at(-1), 429);
  // Someone else is not held up by it.
  assert.equal((await call(store, { action: "join", code: "AAAAAA" }, "8.8.8.8")).status, 404);
});

test("two phones writing at the same moment both land", async () => {
  const store = memoryStore();
  const made = await call(store, { action: "create", name: "Ash" });
  const a = { jarId: made.body.jarId as string, key: made.body.key as string };
  const joined = await call(store, { action: "join", code: (await call(store, { action: "invite", ...a })).body.code, name: "Bo" });
  const b = { jarId: a.jarId, key: joined.body.key as string };
  const one = entry({ id: "one", refId: "spot-one" });
  const two = entry({ id: "two", refId: "spot-two", date: "2026-12-21" });
  const [ra, rb] = await Promise.all([
    call(store, { action: "ops", ...a, ops: [{ id: "x1", t: "date.put", entry: one }] }),
    call(store, { action: "ops", ...b, ops: [{ id: "x2", t: "date.put", entry: two }] }),
  ]);
  assert.equal(ra.status, 200);
  assert.equal(rb.status, 200);
  const jar = await store.get(a.jarId);
  assert.deepEqual(jar!.doc.dates.map((d) => d.id).sort(), ["one", "two"]);
});

// ---- saved for later, jar night, one line about a date ------------------------------

const idea = (over: Partial<SavedIdea> = {}): SavedIdea => ({ refId: "spot-a", refType: "spot", kindId: "live-music", title: "A made-up music room", at: "2026-12-11T20:00:00.000Z", ...over });

test("saved for later: kept once, and off the list when picked or nevered", () => {
  let doc = docWith(["ash", "bo"]);
  doc = applyOp(doc, "ash", { id: opId(), t: "save.add", idea: idea() });
  doc = applyOp(doc, "bo", { id: opId(), t: "save.add", idea: idea() });
  assert.equal(doc.saved.length, 1, "the same idea is not saved twice");
  assert.equal(doc.saved[0].by, "ash", "who saved it is decided here, not by the phone");

  // What a phone sends is checked: no title, no place on the list. A last day must be a day.
  assert.equal(cleanSaved({ ...idea(), title: "" }), null);
  assert.equal(cleanSaved({ ...idea(), refType: "nonsense" }), null);
  assert.equal(cleanSaved({ ...idea(), until: "next week" })!.until, undefined);
  assert.equal(cleanSaved({ ...idea(), until: "2026-12-20" })!.until, "2026-12-20");

  // Picking it is what saving was for: it comes off the list.
  const picked = applyOp(doc, "bo", put(entry({ refId: "spot-a" })));
  assert.equal(picked.saved.length, 0);
  // So does "never show this again", for the place or for its whole kind.
  assert.equal(applyOp(doc, "bo", { id: opId(), t: "never.add", key: "spot-a" }).saved.length, 0);
  assert.equal(applyOp(doc, "bo", { id: opId(), t: "never.add", key: "kind:live-music" }).saved.length, 0);
  assert.equal(applyOp(doc, "bo", { id: opId(), t: "never.add", key: "spot-other" }).saved.length, 1);
  assert.equal(applyOp(doc, "bo", { id: opId(), t: "save.remove", refId: "spot-a" }).saved.length, 0);
});

test("jar night: one evening a week, in the shared calendar with one alert", () => {
  let doc = docWith(["ash", "bo"]);
  doc = applyOp(doc, "ash", { id: opId(), t: "ritual", ritual: { day: 4, minute: 20 * 60 } });
  assert.deepEqual(doc.ritual, { day: 4, minute: 1200 });
  // Nonsense leaves what was there.
  doc = applyOp(doc, "bo", { id: opId(), t: "ritual", ritual: { day: 9, minute: -5 } as never });
  assert.deepEqual(doc.ritual, { day: 4, minute: 1200 });
  assert.equal(cleanRitual({ day: 2.5, minute: 60 }), null);

  // Friday Dec 11, 2026: a Thursday jar night starts the next Thursday, and a Friday one starts today.
  const friday = new Date("2026-12-11T20:00:00Z");
  const ics = buildFeed([], friday, doc.ritual);
  assert.ok(ics.includes("DTSTART;TZID=America/Los_Angeles:20261217T200000"));
  assert.ok(ics.includes("RRULE:FREQ=WEEKLY") && ics.includes("BEGIN:VTIMEZONE"));
  assert.equal(ics.match(/BEGIN:VALARM/g)?.length, 1, "one alert, never more");
  assert.ok(buildFeed([], friday, { day: 5, minute: 18 * 60 + 30 }).includes("DTSTART;TZID=America/Los_Angeles:20261211T183000"));
  assert.ok(buildRitualIcs({ day: 4, minute: 1200 }, friday).includes("SUMMARY:Jar night"));

  // Turned off, it is gone from the calendar.
  doc = applyOp(doc, "bo", { id: opId(), t: "ritual", ritual: null });
  assert.equal(doc.ritual, null);
  assert.ok(!buildFeed([], friday, doc.ritual).includes("RRULE"));

  // The other phone is told, because a ritual only works when both know it exists.
  const before = { dates: [], nevers: [], saved: [], ritual: null };
  assert.deepEqual(newsFrom(before, { ...before, ritual: { day: 4, minute: 1200 } }, "ash", "bo", "2026-12-11"), [{ title: "Bo set jar night", description: "Thursdays at 8pm" }]);
  assert.deepEqual(newsFrom(before, { ...before, saved: [idea()] }, "ash", "bo", "2026-12-11"), [], "a save is not news");
});

test("one line about a date: short, optional, and only about a real plan", () => {
  const plan = entry({ id: "plan", date: "2026-12-05" });
  let doc = applyOp(docWith(["ash", "bo"]), "ash", put(plan));
  doc = applyOp(doc, "bo", { id: opId(), t: "date.note", dateId: "plan", note: "  the corner table,\nand the rain  " });
  assert.equal(doc.dates[0].note, "the corner table, and the rain");
  doc = applyOp(doc, "ash", { id: opId(), t: "date.note", dateId: "plan", note: "x".repeat(400) });
  assert.equal(doc.dates[0].note!.length, NOTE_LENGTH);
  doc = applyOp(doc, "ash", { id: opId(), t: "date.note", dateId: "plan", note: "   " });
  assert.ok(!("note" in doc.dates[0]), "an empty line takes it away");

  // Something still only asked is not a date yet.
  let asking = applyOp(docWith(["ash", "bo"], "both"), "ash", put(entry({ id: "ask" })));
  asking = applyOp(asking, "ash", { id: opId(), t: "date.note", dateId: "ask", note: "too soon" });
  assert.equal(asking.dates[0].note, undefined);
});

test("a plan's second stop can be added, changed and taken off by either one", () => {
  const plan = entry({ id: "plan", minutes: 120 });
  let doc = applyOp(docWith(["ash", "bo"]), "ash", put(plan));
  const then = { title: "A made-up noodle house", label: "dinner", order: "after" as const, where: "Oakland", url: "https://example.com/noodles", group: "food" as const };
  const route = "https://www.google.com/maps/dir/?api=1&destination=example";
  doc = applyOp(doc, "bo", { id: opId(), t: "date.then", dateId: "plan", then, mapsUrl: route, minutes: 210 });
  assert.deepEqual(doc.dates[0].then, then);
  assert.equal(doc.dates[0].by, "ash", "who locked it in stays who locked it in");
  assert.equal(doc.dates[0].minutes, 210);
  assert.equal(doc.dates[0].mapsUrl, route);
  assert.ok(isPlan(doc.dates[0]), "changing a stop never turns a plan back into a question");

  // A different one replaces it; something that is not a stop takes it off.
  doc = applyOp(doc, "ash", { id: opId(), t: "date.then", dateId: "plan", then: { ...then, title: "A made-up ice cream counter", label: "dessert" }, mapsUrl: route, minutes: 180 });
  assert.equal(doc.dates[0].then?.title, "A made-up ice cream counter");
  doc = applyOp(doc, "ash", { id: opId(), t: "date.then", dateId: "plan", then: null, mapsUrl: plan.mapsUrl, minutes: 120 });
  assert.ok(!("then" in doc.dates[0]));
  assert.equal(doc.dates[0].minutes, 120);
  assert.equal(doc.dates[0].mapsUrl, plan.mapsUrl);

  // Not on something still only asked, and not on a date that is done.
  let asking = applyOp(docWith(["ash", "bo"], "both"), "ash", put(entry({ id: "ask" })));
  asking = applyOp(asking, "ash", { id: opId(), t: "date.then", dateId: "ask", then, mapsUrl: route });
  assert.equal(asking.dates[0].then, undefined);
  const done: JarDoc = { ...docWith(["ash", "bo"]), dates: [entry({ id: "done", status: "done" })] };
  assert.equal(applyOp(done, "ash", { id: opId(), t: "date.then", dateId: "done", then, mapsUrl: route }).dates[0].then, undefined);
});

test("a jar from before the saved list still loads, and two phones share what each had saved", async () => {
  const old = { ...emptyDoc() } as Partial<JarDoc>;
  delete old.saved;
  delete old.ritual;
  assert.deepEqual(normalize(old as JarDoc).saved, []);
  assert.equal(normalize(old as JarDoc).ritual, null);

  const store = memoryStore();
  const made = await call(store, { action: "create", name: "Ash", saved: [idea()], ritual: { day: 4, minute: 1200 } });
  const a = { jarId: made.body.jarId as string, key: made.body.key as string };
  assert.deepEqual((made.body.view as JarView).ritual, { day: 4, minute: 1200 });
  const code = (await call(store, { action: "invite", ...a })).body.code;
  const joined = await call(store, { action: "join", code, name: "Bo", saved: [idea(), idea({ refId: "spot-b", title: "Another made-up place" })] });
  const view = joined.body.view as JarView;
  assert.deepEqual(view.saved.map((x) => x.refId), ["spot-a", "spot-b"]);
  assert.deepEqual(view.ritual, { day: 4, minute: 1200 }, "the jar's night stands when a second phone joins");

  // A stored jar that predates the fields is read without a hitch.
  const stored = await store.get(a.jarId);
  const bare = { ...stored!.doc } as Partial<JarDoc>;
  delete bare.saved;
  delete bare.ritual;
  assert.ok(await store.save(a.jarId, stored!.version, bare as JarDoc));
  const b = { jarId: a.jarId, key: joined.body.key as string };
  const after = await call(store, { action: "ops", ...b, ops: [{ id: "s1", t: "save.add", idea: idea({ refId: "spot-c" }) }] });
  assert.equal(after.status, 200);
  assert.deepEqual((after.body.view as JarView).saved.map((x) => x.refId), ["spot-c"]);
});

// ---- photos on a date ---------------------------------------------------------------
// No real pictures here: a few bytes that start the way a JPEG does.

const pid = (n: number) => `madeupphoto${String(n).padStart(4, "0")}`;
const ref = (n: number): PhotoRef => ({ id: pid(n), w: 1600, h: 1200, at: "2026-12-11T20:00:00.000Z" });
const jpeg = (fill: number, size = 2000) => {
  const b = new Uint8Array(size).fill(fill);
  b.set([0xff, 0xd8, 0xff, 0xe0]);
  return b;
};
const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64");

test("a date keeps a small set of photos, and only a real plan has any", () => {
  let doc = applyOp(docWith(["ash", "bo"]), "ash", put(entry({ id: "plan", date: "2026-12-05" })));
  for (let i = 0; i < MAX_PHOTOS + 5; i++) doc = applyOp(doc, i % 2 ? "ash" : "bo", { id: opId(), t: "photo.add", dateId: "plan", photo: ref(i) });
  assert.equal(doc.dates[0].photos!.length, MAX_PHOTOS, "the best few, not the camera roll");
  assert.equal(doc.dates[0].photos![1].by, "ash", "who added it is decided here");
  doc = applyOp(doc, "ash", { id: opId(), t: "photo.add", dateId: "plan", photo: ref(0) });
  assert.equal(doc.dates[0].photos!.filter((x) => x.id === pid(0)).length, 1, "the same photo is not added twice");

  doc = applyOp(doc, "bo", { id: opId(), t: "photo.remove", dateId: "plan", photoId: pid(0) });
  assert.equal(doc.dates[0].photos!.length, MAX_PHOTOS - 1);
  assert.ok(!photoIds(doc).has(pid(0)) && photoIds(doc).has(pid(1)));

  // What a phone sends is checked: an id is letters and digits only, a size is a size.
  assert.equal(cleanPhoto({ ...ref(1), id: "../../etc/passwd" }), null);
  assert.equal(cleanPhoto({ ...ref(1), w: 0 }), null);
  assert.equal(cleanPhoto({ ...ref(1), by: "someone-else" })!.by, undefined);
  assert.equal(cleanEntry({ ...entry(), photos: [ref(1), ref(1), { id: "bad" }] })!.photos!.length, 1);

  // Something still only asked is not a date yet.
  let asking = applyOp(docWith(["ash", "bo"], "both"), "ash", put(entry({ id: "ask" })));
  asking = applyOp(asking, "ash", { id: opId(), t: "photo.add", dateId: "ask", photo: ref(1) });
  assert.equal(asking.dates[0].photos, undefined);

  // The last one off leaves no empty list behind.
  let one = applyOp(docWith(["ash"]), "ash", put(entry({ id: "p" })));
  one = applyOp(one, "ash", { id: opId(), t: "photo.add", dateId: "p", photo: ref(1) });
  one = applyOp(one, "ash", { id: opId(), t: "photo.remove", dateId: "p", photoId: pid(1) });
  assert.ok(!("photos" in one.dates[0]));
});

test("a photo reaches the other phone, only members can fetch it, and removing it removes it for good", async () => {
  const store = memoryStore();
  const photos = memoryPhotos();
  const go = (body: Record<string, unknown>, ip = "1.1.1.1") => handle(store, body, ip, photos);
  const pic = (body: Record<string, unknown>, ip = "1.1.1.1") => handlePhoto(store, photos, body, ip);

  const plan = entry({ id: "plan", date: "2026-12-05" });
  const made = await go({ action: "create", name: "Ash", dates: [{ ...plan, photos: [ref(1)] }] });
  const a = { jarId: made.body.jarId as string, key: made.body.key as string };
  const joined = await go({ action: "join", code: (await go({ action: "invite", ...a })).body.code, name: "Bo" });
  const b = { jarId: a.jarId, key: joined.body.key as string };
  assert.equal((joined.body.view as JarView).dates[0].photos![0].id, pid(1), "a photo added before linking comes along");

  const one = jpeg(7);
  // The date has to point at a photo before its picture is taken in.
  assert.equal((await pic({ action: "put", ...a, id: pid(2), data: b64(one) })).status, 404);
  assert.equal((await pic({ action: "put", ...a, id: pid(1), data: b64(one) })).status, 200);
  assert.equal((await pic({ action: "put", ...a, id: pid(1), data: b64(jpeg(9)) })).status, 200, "sending it twice is harmless");

  // The other phone gets exactly what was sent. Nobody else gets anything.
  const got = await pic({ action: "get", ...b, id: pid(1) });
  assert.ok("bytes" in got && Buffer.from(got.bytes).equals(Buffer.from(one)));
  assert.equal((await pic({ action: "get", jarId: a.jarId, key: "not-a-key", id: pid(1) })).status, 401);
  assert.equal((await pic({ action: "get", ...b, id: "../" + pid(1) })).status, 400);
  const other = await go({ action: "create", name: "Stranger" }, "7.7.7.7");
  assert.equal((await pic({ action: "get", jarId: other.body.jarId, key: other.body.key, id: pid(1) }, "7.7.7.7")).status, 404, "another jar's key opens nothing here");

  // Only a picture, and only a small one.
  await go({ action: "ops", ...b, ops: [{ id: "o1", t: "photo.add", dateId: "plan", photo: ref(2) }] });
  assert.equal((await pic({ action: "put", ...b, id: pid(2), data: b64(new Uint8Array(500).fill(65)) })).status, 400);
  assert.equal((await pic({ action: "put", ...b, id: pid(2), data: b64(jpeg(1, MAX_PHOTO_BYTES + 10)) })).status, 413);
  assert.equal((await pic({ action: "get", ...a, id: pid(2) })).status, 404, "listed, but its picture has not arrived yet");
  assert.equal((await pic({ action: "put", ...b, id: pid(2), data: b64(jpeg(2)) })).status, 200);

  // Removed from the date: gone from the server too.
  await go({ action: "ops", ...a, ops: [{ id: "o2", t: "photo.remove", dateId: "plan", photoId: pid(1) }] });
  assert.equal(await photos.get(a.jarId, pid(1)), null);
  // A cancelled date can come back with Undo, so its pictures wait with it.
  await go({ action: "ops", ...a, ops: [{ id: "o3", t: "date.remove", dateId: "plan" }] });
  assert.ok(await photos.get(a.jarId, pid(2)));
  await go({ action: "ops", ...a, ops: [{ id: "o4", t: "date.restore", dateId: "plan" }] });
  assert.equal((await pic({ action: "get", ...a, id: pid(2) })).status, 200);

  // Both unlink: the jar and every picture in it are gone.
  await go({ action: "leave", ...a });
  await go({ action: "leave", ...b });
  assert.equal(await photos.get(a.jarId, pid(2)), null);
});

test("the photo store has a ceiling, and linking keeps both phones' photos of the same night", async () => {
  const store = memoryStore();
  const photos = memoryPhotos({ jar: 1 });
  const plan = entry({ id: "plan", date: "2026-12-05", refId: "spot-same" });
  const made = await handle(store, { action: "create", name: "Ash", dates: [{ ...plan, photos: [ref(1), ref(2)] }] }, "1.1.1.1", photos);
  const a = { jarId: made.body.jarId as string, key: made.body.key as string };
  assert.equal((await handlePhoto(store, photos, { action: "put", ...a, id: pid(1), data: b64(jpeg(1)) }, "1.1.1.1")).status, 200);
  assert.equal((await handlePhoto(store, photos, { action: "put", ...a, id: pid(2), data: b64(jpeg(2)) }, "1.1.1.1")).status, 507, "past the ceiling a photo stays on its phone");

  // Bo had the same plan on his own phone, with his own photos of it.
  const code = (await handle(store, { action: "invite", ...a }, "1.1.1.1", photos)).body.code;
  const joined = await handle(store, { action: "join", code, name: "Bo", dates: [{ ...plan, id: "plan-on-bo", photos: [ref(2), ref(3)] }] }, "2.2.2.2", photos);
  const dates = (joined.body.view as JarView).dates;
  assert.equal(dates.length, 1, "one plan, not two");
  assert.deepEqual(dates[0].photos!.map((x) => x.id), [pid(1), pid(2), pid(3)]);
});

test("one plan as a calendar file: one entry, the same one the shared calendar has", () => {
  const now = new Date("2026-12-11T20:00:00Z");
  const timed = entry({ id: "made-up:2026-12-19:x" });
  const ics = buildPlanIcs(timed, now);
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /END:VCALENDAR\r\n$/);
  assert.equal((ics.match(/BEGIN:VEVENT/g) ?? []).length, 1);
  assert.match(ics, /DTSTART:20261220T033000Z/, "7:30pm Pacific, said in UTC");
  assert.ok(ics.replace(/\r\n /g, "").includes("URL:https://example.com/show"), "the date's own page goes along");
  const uid = /UID:[^\r]+/.exec(ics)?.[0];
  assert.ok(uid && buildFeed([timed], now).includes(uid), "same id as in the shared calendar");

  // No true clock time: a day, never a made-up hour.
  const untimed = buildPlanIcs(entry({ startMin: null }), now);
  assert.match(untimed, /DTSTART;VALUE=DATE:20261219/);
  assert.ok(!/DTSTART:\d/.test(untimed));

  // Two stops are named in one line, in order.
  const two = buildPlanIcs(entry({ then: { order: "after", title: "A made-up noodle bar", url: "https://example.com/noodles" } as DateEntry["then"] }), now);
  assert.ok(two.replace(/\r\n /g, "").includes("SUMMARY:Date: A made-up music room\\, then A made-up noodle bar"));
});
