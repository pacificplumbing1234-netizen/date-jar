// npm test
// The shared jar's rules, against a store that lives in memory. No network, no
// database, and nobody's real plans: every date here is made up.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { DateEntry } from "../picker/types";
import { applyOp, asksFirst, cleanEntry, emptyDoc, isPlan, type JarDoc, type JarOp, type JarView } from "./doc";
import { buildFeed } from "./feed";
import { CODE_LENGTH, handle, normalCode } from "./server";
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
