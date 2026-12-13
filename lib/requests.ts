// Cities people ask for ("Not here yet" on the home screen's city sheet). Server only.
//
// Only the city's name is kept, with how many times it was asked for and when, so the
// list says which towns people want and never who wanted them. The daily run passes new
// ones on (scripts/city-requests.ts) and marks them sent.
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { databaseUrl } from "./jar/store";

export const CITY_MAX = 60;

/** A city as typed, cleaned to letters, spaces and the few marks a place name uses. Null when nothing usable is left. */
export function cleanCity(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw
    .normalize("NFC")
    .replace(/[^\p{L}\p{M} ,.'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, CITY_MAX)
    .trim();
  return /\p{L}{2}/u.test(s) ? s : null;
}

/** One key per town however it was typed: "Chico, CA", "chico ca" and "Chico CA." are one request. */
export const cityKey = (city: string): string =>
  city
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z]+/g, " ")
    .trim();

export interface CityRequest {
  key: string;
  /** as it was first typed */
  city: string;
  n: number;
  firstAt: string;
  lastAt: string;
}

export interface RequestStore {
  add(city: string): Promise<void>;
  /** Requests asked for since they were last passed on (or never passed on), most asked first. */
  unsent(): Promise<CityRequest[]>;
  markSent(keys: string[]): Promise<void>;
}

export function memoryRequests(): RequestStore {
  const rows = new Map<string, CityRequest & { sentAt: string | null }>();
  return {
    async add(city) {
      const key = cityKey(city);
      const now = new Date().toISOString();
      const old = rows.get(key);
      rows.set(key, old ? { ...old, n: old.n + 1, lastAt: now } : { key, city, n: 1, firstAt: now, lastAt: now, sentAt: null });
    },
    async unsent() {
      return [...rows.values()]
        .filter((r) => !r.sentAt || r.lastAt > r.sentAt)
        .sort((a, b) => b.n - a.n)
        .map((r) => ({ key: r.key, city: r.city, n: r.n, firstAt: r.firstAt, lastAt: r.lastAt }));
    },
    async markSent(keys) {
      const now = new Date().toISOString();
      for (const k of keys) {
        const r = rows.get(k);
        if (r) r.sentAt = now;
      }
    },
  };
}

type Sql = NeonQueryFunction<false, false>;
type Row = Record<string, unknown>;

function postgresRequests(url: string): RequestStore {
  const sql: Sql = neon(url);
  let made: Promise<unknown> | null = null;
  async function run<T>(query: () => Promise<T>): Promise<T> {
    try {
      return await query();
    } catch (err) {
      if ((err as { code?: string })?.code !== "42P01") throw err; // undefined_table
      made ??= sql`create table if not exists city_request (
        key text primary key,
        city text not null,
        n integer not null default 1,
        first_at timestamptz not null default now(),
        last_at timestamptz not null default now(),
        sent_at timestamptz
      )`;
      await made;
      return query();
    }
  }
  return {
    async add(city) {
      await run(
        () => sql`insert into city_request (key, city) values (${cityKey(city)}, ${city})
                  on conflict (key) do update set n = city_request.n + 1, last_at = now()`,
      );
    },
    async unsent() {
      const rows = (await run(
        () => sql`select key, city, n, first_at, last_at from city_request
                  where sent_at is null or last_at > sent_at order by n desc, first_at`,
      )) as Row[];
      return rows.map((r) => ({ key: String(r.key), city: String(r.city), n: Number(r.n), firstAt: String(r.first_at), lastAt: String(r.last_at) }));
    },
    async markSent(keys) {
      if (keys.length) await run(() => sql`update city_request set sent_at = now() where key = any(${keys})`);
    },
  };
}

const shared = globalThis as { __dateJarRequests?: RequestStore };

/** Where requests are kept on this deployment: the same database as linked jars, or none. */
export function getRequestStore(): RequestStore | null {
  if (shared.__dateJarRequests) return shared.__dateJarRequests;
  const url = databaseUrl();
  if (url) shared.__dateJarRequests = postgresRequests(url);
  else if (process.env.JAR_STORE === "memory") shared.__dateJarRequests = memoryRequests();
  return shared.__dateJarRequests ?? null;
}
