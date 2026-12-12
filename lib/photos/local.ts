// The pictures, kept on the phone (IndexedDB). This is where every photo
// lives: one a phone added, and one that arrived from the other phone. The
// list of dates only points at them by id. Browser only.
//
// Three small tables: `full` holds the picture, `thumb` its small copy, and
// `meta` says whether the other phone's side has it yet. They are apart so
// that a wall of small copies never loads a full picture, and asking "what is
// still to send?" loads none at all.

const NAME = "datejar-photos";
const FULL = "full";
const THUMB = "thumb";
const META = "meta";

interface Bytes {
  id: string;
  bytes: ArrayBuffer;
}

export interface PhotoMeta {
  id: string;
  /** the server has it (or it came from there) */
  sent: boolean;
  /** when this phone got it, ms */
  at: number;
}

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of [FULL, THUMB, META]) if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("no storage"));
  });
  // A failed open (storage blocked) should be tried again next time, not remembered.
  opening.catch(() => {
    opening = null;
  });
  return opening;
}

const done = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("storage error"));
  });

const finished = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("storage error"));
    tx.onabort = () => reject(tx.error ?? new Error("storage full"));
  });

const JPEG = "image/jpeg";

export async function putPhoto(id: string, full: Blob, thumb: Blob, sent: boolean): Promise<void> {
  // Read the bytes before the transaction opens: it closes by itself if left waiting.
  const [f, t] = await Promise.all([full.arrayBuffer(), thumb.arrayBuffer()]);
  const db = await open();
  const tx = db.transaction([FULL, THUMB, META], "readwrite");
  tx.objectStore(FULL).put({ id, bytes: f } satisfies Bytes);
  tx.objectStore(THUMB).put({ id, bytes: t } satisfies Bytes);
  tx.objectStore(META).put({ id, sent, at: Date.now() } satisfies PhotoMeta);
  await finished(tx);
}

async function read(table: string, id: string): Promise<Blob | null> {
  const db = await open();
  const rec = (await done(db.transaction(table).objectStore(table).get(id))) as Bytes | undefined;
  return rec ? new Blob([rec.bytes], { type: JPEG }) : null;
}

/** The small copy, for strips and grids. */
export const getThumb = (id: string) => read(THUMB, id);
/** The picture itself, for the viewer, for sharing and for sending to the other phone. */
export const getFull = (id: string) => read(FULL, id);

/** Every photo this phone has, without loading any of them. */
export async function listPhotos(): Promise<PhotoMeta[]> {
  const db = await open();
  return (await done(db.transaction(META).objectStore(META).getAll())) as PhotoMeta[];
}

export async function markSent(id: string, sent: boolean): Promise<void> {
  const db = await open();
  const tx = db.transaction(META, "readwrite");
  const store = tx.objectStore(META);
  const meta = (await done(store.get(id))) as PhotoMeta | undefined;
  if (meta) store.put({ ...meta, sent });
  await finished(tx);
}

export async function deletePhotos(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await open();
  const tx = db.transaction([FULL, THUMB, META], "readwrite");
  for (const id of ids) for (const name of [FULL, THUMB, META]) tx.objectStore(name).delete(id);
  await finished(tx);
}

/** Ask the phone not to clear these when it runs low on space. It may say no, and that is fine. */
export function keepSafe(): void {
  try {
    void navigator.storage?.persist?.();
  } catch {
    // not offered here
  }
}
