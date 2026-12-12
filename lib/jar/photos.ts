// Where the pictures themselves are kept so a second phone can get them.
// Server only. A photo is small by the time it arrives (the phone shrinks it
// and drops where it was taken), it is stored under its jar, and it can only
// be read with that jar's id and a member's key (lib/jar/server.ts). Nothing
// here has a public address.
//
// They live in the same Postgres database as the jars, in their own table: one
// couple's photos are a few hundred megabytes at most, and it means nothing
// new to set up. The whole table is capped so that nobody can fill the
// database through it; past the cap a photo simply stays on the phone that
// added it.
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { createTables, databaseUrl } from "./store";

/** One photo, as the phone sends it: a JPEG no larger than this. */
export const MAX_PHOTO_BYTES = 700_000;
/** Photos kept for one jar. */
export const MAX_JAR_PHOTOS = 600;
/** Everything in the table, all jars together. The free database holds 500 MB; the jars need room too. */
const MAX_TOTAL_BYTES = 330_000_000;

export interface PhotoStore {
  /** "full" when the jar or the table has no room left. Putting the same photo twice changes nothing. */
  put(jarId: string, id: string, bytes: Uint8Array): Promise<"ok" | "full">;
  get(jarId: string, id: string): Promise<Uint8Array | null>;
  drop(jarId: string, ids: string[]): Promise<void>;
  /** when the jar itself is removed */
  dropAll(jarId: string): Promise<void>;
}

// ---- memory (local runs and tests) ----------------------------------------------------

export function memoryPhotos(limits: { jar?: number; total?: number } = {}): PhotoStore {
  const jars = new Map<string, Map<string, Uint8Array>>();
  const total = () => [...jars.values()].reduce((n, m) => n + [...m.values()].reduce((k, b) => k + b.length, 0), 0);
  return {
    async put(jarId, id, bytes) {
      const jar = jars.get(jarId) ?? new Map<string, Uint8Array>();
      if (jar.has(id)) return "ok";
      if (jar.size >= (limits.jar ?? MAX_JAR_PHOTOS) || total() + bytes.length > (limits.total ?? MAX_TOTAL_BYTES)) return "full";
      jar.set(id, bytes.slice());
      jars.set(jarId, jar);
      return "ok";
    },
    async get(jarId, id) {
      return jars.get(jarId)?.get(id)?.slice() ?? null;
    },
    async drop(jarId, ids) {
      for (const id of ids) jars.get(jarId)?.delete(id);
    },
    async dropAll(jarId) {
      jars.delete(jarId);
    },
  };
}

// ---- Postgres (Neon) -----------------------------------------------------------------

type Sql = NeonQueryFunction<false, false>;
type Row = Record<string, unknown>;

function postgresPhotos(url: string): PhotoStore {
  const sql: Sql = neon(url);
  let made: Promise<void> | null = null;
  // Same as the jars: the table is made the first time it turns out to be missing.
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
  return {
    async put(jarId, id, bytes) {
      const rows = (await run(
        () => sql`select
                    (select count(*) from jar_photo where jar_id = ${jarId}) as mine,
                    (select count(*) from jar_photo where jar_id = ${jarId} and id = ${id}) as same,
                    (select coalesce(sum(size), 0) from jar_photo) as total`,
      )) as Row[];
      if (Number(rows[0]?.same ?? 0) > 0) return "ok";
      if (Number(rows[0]?.mine ?? 0) >= MAX_JAR_PHOTOS || Number(rows[0]?.total ?? 0) + bytes.length > MAX_TOTAL_BYTES) return "full";
      const b64 = Buffer.from(bytes).toString("base64");
      await run(
        () => sql`insert into jar_photo (jar_id, id, bytes, size) values (${jarId}, ${id}, decode(${b64}, 'base64'), ${bytes.length})
                  on conflict (jar_id, id) do nothing`,
      );
      return "ok";
    },
    async get(jarId, id) {
      const rows = (await run(() => sql`select encode(bytes, 'base64') as b from jar_photo where jar_id = ${jarId} and id = ${id}`)) as Row[];
      return rows[0] ? new Uint8Array(Buffer.from(String(rows[0].b), "base64")) : null;
    },
    async drop(jarId, ids) {
      if (ids.length > 0) await run(() => sql`delete from jar_photo where jar_id = ${jarId} and id = any(${ids})`);
    },
    async dropAll(jarId) {
      await run(() => sql`delete from jar_photo where jar_id = ${jarId}`);
    },
  };
}

const shared = globalThis as { __dateJarPhotos?: PhotoStore };

/** The photo store for this deployment, or null when phones cannot be linked here at all. */
export function getPhotoStore(): PhotoStore | null {
  if (shared.__dateJarPhotos) return shared.__dateJarPhotos;
  const url = databaseUrl();
  if (url) shared.__dateJarPhotos = postgresPhotos(url);
  else if (process.env.JAR_STORE === "memory") shared.__dateJarPhotos = memoryPhotos();
  return shared.__dateJarPhotos ?? null;
}
