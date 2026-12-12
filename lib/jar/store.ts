// Where the shared jars are kept. Server only.
//
// In production that is a small Postgres database (Neon, connected through
// Vercel, which sets DATABASE_URL). A jar is one row: its document as JSON and
// a version number, so two phones writing at once cannot overwrite each other
// (a write only lands if the version is still the one that was read).
//
// With JAR_STORE=memory the jars live in this process instead. That is for
// local runs and tests only: they vanish when the server stops.
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import type { JarDoc } from "./doc";

export interface StoredJar {
  version: number;
  doc: JarDoc;
  feed: string;
}

export interface JarStore {
  get(id: string): Promise<StoredJar | null>;
  create(id: string, doc: JarDoc, feed: string): Promise<void>;
  /** Saves only if the stored version is still `expected`. False means someone else wrote first. */
  save(id: string, expected: number, doc: JarDoc): Promise<boolean>;
  remove(id: string): Promise<void>;
  byFeed(feed: string): Promise<StoredJar | null>;
  /** False when the code is already taken. */
  putInvite(code: string, jarId: string, inviter: string, ttlSec: number): Promise<boolean>;
  /** Single use: returns the jar and deletes the code. Null when unknown or expired. */
  takeInvite(code: string): Promise<{ jarId: string; inviter: string } | null>;
  /** Counts one attempt against `key`. False once more than `limit` were made inside the window. */
  allow(key: string, limit: number, windowSec: number): Promise<boolean>;
}

// ---- memory (local runs and tests) ----------------------------------------------------

interface Mem {
  jars: Map<string, StoredJar>;
  invites: Map<string, { jarId: string; inviter: string; until: number }>;
  hits: Map<string, { n: number; until: number }>;
}

export function memoryStore(mem: Mem = { jars: new Map(), invites: new Map(), hits: new Map() }): JarStore {
  const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
  return {
    async get(id) {
      const j = mem.jars.get(id);
      return j ? copy(j) : null;
    },
    async create(id, doc, feed) {
      mem.jars.set(id, { version: 1, doc: copy(doc), feed });
    },
    async save(id, expected, doc) {
      const j = mem.jars.get(id);
      if (!j || j.version !== expected) return false;
      mem.jars.set(id, { version: expected + 1, doc: copy(doc), feed: j.feed });
      return true;
    },
    async remove(id) {
      mem.jars.delete(id);
    },
    async byFeed(feed) {
      for (const j of mem.jars.values()) if (j.feed === feed) return copy(j);
      return null;
    },
    async putInvite(code, jarId, inviter, ttlSec) {
      const now = Date.now();
      const old = mem.invites.get(code);
      if (old && old.until > now) return false;
      mem.invites.set(code, { jarId, inviter, until: now + ttlSec * 1000 });
      return true;
    },
    async takeInvite(code) {
      const inv = mem.invites.get(code);
      mem.invites.delete(code);
      return inv && inv.until > Date.now() ? { jarId: inv.jarId, inviter: inv.inviter } : null;
    },
    async allow(key, limit, windowSec) {
      const now = Date.now();
      const h = mem.hits.get(key);
      const next = h && h.until > now ? { n: h.n + 1, until: h.until } : { n: 1, until: now + windowSec * 1000 };
      mem.hits.set(key, next);
      return next.n <= limit;
    },
  };
}

// ---- Postgres (Neon) -----------------------------------------------------------------

type Sql = NeonQueryFunction<false, false>;
type Row = Record<string, unknown>;

export async function createTables(sql: Sql): Promise<void> {
  await sql`create table if not exists jar (
    id text primary key,
    version integer not null default 1,
    doc jsonb not null,
    feed text not null unique,
    updated_at timestamptz not null default now()
  )`;
  await sql`create table if not exists jar_invite (
    code text primary key,
    jar_id text not null,
    inviter text not null,
    expires_at timestamptz not null
  )`;
  // The pictures of a jar's dates (lib/jar/photos.ts). `size` is kept beside the bytes so the total is cheap to add up.
  await sql`create table if not exists jar_photo (
    jar_id text not null,
    id text not null,
    bytes bytea not null,
    size integer not null,
    created_at timestamptz not null default now(),
    primary key (jar_id, id)
  )`;
  await sql`create table if not exists jar_hit (
    key text primary key,
    n integer not null,
    until timestamptz not null
  )`;
}

function postgresStore(url: string): JarStore {
  const sql = neon(url);
  let made: Promise<void> | null = null;
  // The tables are made the first time one turns out to be missing, not on every cold start.
  async function run<T>(query: () => Promise<T>): Promise<T> {
    try {
      return await query();
    } catch (err) {
      if ((err as { code?: string })?.code !== "42P01") throw err; // undefined_table
      made ??= createTables(sql);
      await made;
      return query();
    }
  }
  const jar = (r: Row | undefined): StoredJar | null =>
    r ? { version: Number(r.version), doc: (typeof r.doc === "string" ? JSON.parse(r.doc) : r.doc) as JarDoc, feed: String(r.feed) } : null;

  return {
    async get(id) {
      const rows = (await run(() => sql`select version, doc, feed from jar where id = ${id}`)) as Row[];
      return jar(rows[0]);
    },
    async create(id, doc, feed) {
      await run(() => sql`insert into jar (id, version, doc, feed) values (${id}, 1, ${JSON.stringify(doc)}::jsonb, ${feed})`);
    },
    async save(id, expected, doc) {
      const rows = (await run(
        () => sql`update jar set doc = ${JSON.stringify(doc)}::jsonb, version = version + 1, updated_at = now()
                  where id = ${id} and version = ${expected} returning version`,
      )) as Row[];
      return rows.length === 1;
    },
    async remove(id) {
      await run(() => sql`delete from jar_invite where jar_id = ${id}`);
      await run(() => sql`delete from jar where id = ${id}`);
    },
    async byFeed(feed) {
      const rows = (await run(() => sql`select version, doc, feed from jar where feed = ${feed}`)) as Row[];
      return jar(rows[0]);
    },
    async putInvite(code, jarId, inviter, ttlSec) {
      await run(() => sql`delete from jar_invite where expires_at < now()`);
      const rows = (await run(
        () => sql`insert into jar_invite (code, jar_id, inviter, expires_at)
                  values (${code}, ${jarId}, ${inviter}, now() + make_interval(secs => ${ttlSec}))
                  on conflict (code) do nothing returning code`,
      )) as Row[];
      return rows.length === 1;
    },
    async takeInvite(code) {
      const rows = (await run(() => sql`delete from jar_invite where code = ${code} and expires_at > now() returning jar_id, inviter`)) as Row[];
      return rows[0] ? { jarId: String(rows[0].jar_id), inviter: String(rows[0].inviter) } : null;
    },
    async allow(key, limit, windowSec) {
      // Old counts are swept out now and then, so nothing about who asked lingers.
      if (Math.random() < 0.05) await run(() => sql`delete from jar_hit where until < now()`);
      const rows = (await run(
        () => sql`insert into jar_hit (key, n, until) values (${key}, 1, now() + make_interval(secs => ${windowSec}))
                  on conflict (key) do update set
                    n = case when jar_hit.until < now() then 1 else jar_hit.n + 1 end,
                    until = case when jar_hit.until < now() then excluded.until else jar_hit.until end
                  returning n`,
      )) as Row[];
      return Number(rows[0]?.n ?? 1) <= limit;
    },
  };
}

// ---- which one --------------------------------------------------------------------------

export const databaseUrl = () => process.env.DATABASE_URL?.trim() || process.env.POSTGRES_URL?.trim() || "";

/** True when this deployment can link phones at all. The app hides linking when it cannot. */
export function linkingOn(): boolean {
  return Boolean(databaseUrl()) || process.env.JAR_STORE === "memory";
}

const shared = globalThis as { __dateJarStore?: JarStore };

/** The store for this deployment, or null when none is set up. */
export function getStore(): JarStore | null {
  if (shared.__dateJarStore) return shared.__dateJarStore;
  const url = databaseUrl();
  if (url) shared.__dateJarStore = postgresStore(url);
  else if (process.env.JAR_STORE === "memory") shared.__dateJarStore = memoryStore();
  return shared.__dateJarStore ?? null;
}
