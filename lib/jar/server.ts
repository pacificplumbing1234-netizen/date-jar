// What the server does with a shared jar. Server only (app/api/jar/route.ts
// calls `handle`). There is no sign-in: a phone holds the jar's id and its own
// random key, and both are needed for every request. A second phone gets in
// with a short code the first one shows, good for a day and for one use.
import { createHash, randomBytes, randomInt } from "node:crypto";
import { addMember, applyOp, cleanName, cleanRitual, emptyDoc, mergeSeed, normalize, removeMember, viewFor, type JarDoc, type JarOp, type JarView } from "./doc";
import type { JarStore, StoredJar } from "./store";

export interface Reply {
  status: number;
  body: Record<string, unknown>;
}

const reply = (status: number, body: Record<string, unknown>): Reply => ({ status, body });
const token = (bytes: number) => randomBytes(bytes).toString("base64url");
export const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

/** No 0/O, 1/I/L: a code is read off one phone and typed on another. */
const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 6;
export const INVITE_HOURS = 24;
const MAX_OPS = 60;
const TRIES = 5;

const makeCode = () => Array.from({ length: CODE_LENGTH }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join("");
/** What was typed, as the code it means: spaces and dashes dropped, upper case. */
export const normalCode = (v: unknown) => (typeof v === "string" ? v.toUpperCase().replace(/[^A-Z0-9]/g, "") : "");

/** A jar as stored, with anything an older jar lacks filled in. */
async function load(store: JarStore, jarId: string): Promise<StoredJar | null> {
  const jar = await store.get(jarId);
  return jar ? { ...jar, doc: normalize(jar.doc) } : null;
}

interface Session {
  jarId: string;
  me: string;
  jar: StoredJar;
}

async function session(store: JarStore, body: Record<string, unknown>): Promise<Session | null> {
  const { jarId, key } = body;
  if (typeof jarId !== "string" || typeof key !== "string" || jarId.length > 80 || key.length > 120) return null;
  const jar = await load(store, jarId);
  if (!jar) return null;
  const hash = hashKey(key);
  const member = jar.doc.members.find((m) => m.keyHash === hash);
  return member ? { jarId, me: member.id, jar } : null;
}

/**
 * Read, change, save, and if the other phone saved in between, read again and
 * retry. `change` returns null to leave the jar as it is.
 */
async function update(store: JarStore, jarId: string, first: StoredJar, change: (doc: JarDoc) => JarDoc | null): Promise<StoredJar | null> {
  let jar: StoredJar | null = first;
  for (let i = 0; i < TRIES && jar; i++) {
    const next = change(jar.doc);
    if (!next) return jar;
    if (await store.save(jarId, jar.version, next)) return { version: jar.version + 1, doc: next, feed: jar.feed };
    jar = await load(store, jarId);
  }
  return null;
}

const view = (jar: StoredJar, me: string): JarView => viewFor(jar.doc, me, jar.version, jar.feed);

export async function handle(store: JarStore, body: Record<string, unknown>, address: string): Promise<Reply> {
  // The address only slows down guessing. It is counted as a short hash, never kept as it is.
  const ip = hashKey(address).slice(0, 16);
  switch (body.action) {
    // The first phone: a new jar holding what this phone already had.
    case "create": {
      if (!(await store.allow(`create:${ip}`, 8, 3600))) return reply(429, { error: "slow-down" });
      const jarId = token(18);
      const key = token(24);
      const me = token(6);
      let doc: JarDoc = { ...emptyDoc(), members: [{ id: me, keyHash: hashKey(key), name: cleanName(body.name), joinedAt: new Date().toISOString() }] };
      doc = { ...mergeSeed(doc, me, body.dates, body.nevers, body.saved), ritual: cleanRitual(body.ritual) };
      const feed = token(18);
      await store.create(jarId, doc, feed);
      return reply(200, { jarId, key, view: viewFor(doc, me, 1, feed) });
    }

    // A code for the other phone.
    case "invite": {
      const s = await session(store, body);
      if (!s) return reply(401, { error: "gone" });
      if (!(await store.allow(`invite:${s.jarId}`, 20, 3600))) return reply(429, { error: "slow-down" });
      for (let i = 0; i < TRIES; i++) {
        const code = makeCode();
        if (await store.putInvite(code, s.jarId, s.me, INVITE_HOURS * 3600)) return reply(200, { code, hours: INVITE_HOURS });
      }
      return reply(500, { error: "try-again" });
    }

    // The second phone, with the code.
    case "join": {
      if (!(await store.allow(`join:${ip}`, 12, 3600))) return reply(429, { error: "slow-down" });
      const code = normalCode(body.code);
      if (code.length !== CODE_LENGTH) return reply(400, { error: "bad-code" });
      const invite = await store.takeInvite(code);
      const jar = invite ? await load(store, invite.jarId) : null;
      if (!invite || !jar) return reply(404, { error: "bad-code" });
      const key = token(24);
      const me = token(6);
      const member = { id: me, keyHash: hashKey(key), name: cleanName(body.name), joinedAt: new Date().toISOString() };
      const saved = await update(store, invite.jarId, jar, (doc) => mergeSeed(addMember(doc, member, invite.inviter), me, body.dates, body.nevers, body.saved));
      if (!saved) return reply(409, { error: "try-again" });
      return reply(200, { jarId: invite.jarId, key, view: view(saved, me) });
    }

    // Anything new? The phone says which version it has.
    case "sync": {
      const s = await session(store, body);
      if (!s) return reply(401, { error: "gone" });
      if (body.version === s.jar.version) return reply(200, { same: true });
      return reply(200, { view: view(s.jar, s.me) });
    }

    // Changes made on this phone, in the order they were made.
    case "ops": {
      const s = await session(store, body);
      if (!s) return reply(401, { error: "gone" });
      const ops = (Array.isArray(body.ops) ? body.ops : []).slice(0, MAX_OPS) as JarOp[];
      const saved = await update(store, s.jarId, s.jar, (doc) => {
        // A phone that was replaced while it was offline has no say any more.
        if (!doc.members.some((m) => m.id === s.me)) return null;
        const next = ops.reduce((d, op) => applyOp(d, s.me, op), doc);
        return next === doc ? null : next;
      });
      if (!saved) return reply(409, { error: "try-again" });
      if (!saved.doc.members.some((m) => m.id === s.me)) return reply(401, { error: "gone" });
      return reply(200, { view: view(saved, s.me) });
    }

    // Unlink this phone. The last one out removes the jar.
    case "leave": {
      const s = await session(store, body);
      if (!s) return reply(200, { ok: true });
      const saved = await update(store, s.jarId, s.jar, (doc) => removeMember(doc, s.me));
      if (saved && saved.doc.members.length === 0) await store.remove(s.jarId);
      return reply(200, { ok: true });
    }

    default:
      return reply(400, { error: "unknown" });
  }
}
