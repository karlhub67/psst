// The photos, videos and voice notes of an Ultimate Gift draft, kept in this browser (IndexedDB) so they survive leaving the site.
// localStorage can't hold files, and the server forgets uploads that were never sent after a day, so the file itself is kept here
// and sent again if the draft comes back late. Everything is best effort: when storage isn't available the draft just keeps the words.
const DB = "psst-draft";
const STORE = "media";

function open(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    if (typeof indexedDB === "undefined") { no(new Error("no storage")); return; }
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore(STORE); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error ?? new Error("storage failed"));
  });
}

async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  try {
    const db = await open();
    return await new Promise<T | undefined>((ok) => {
      const tx = db.transaction(STORE, mode);
      const req = f(tx.objectStore(STORE));
      tx.oncomplete = () => { db.close(); ok(req ? (req.result as T) : undefined); };
      tx.onerror = tx.onabort = () => { db.close(); ok(undefined); };
    });
  } catch { return undefined; }
}

export const putBlob = (key: string, blob: Blob) => run("readwrite", (s) => { s.put(blob, key); }).then(() => undefined);
export const getBlob = (key: string) => run<Blob | undefined>("readonly", (s) => s.get(key) as IDBRequest<Blob | undefined>).then((b) => (b instanceof Blob ? b : undefined));
export const delBlob = (key: string) => run("readwrite", (s) => { s.delete(key); }).then(() => undefined);
export const clearBlobs = () => run("readwrite", (s) => { s.clear(); }).then(() => undefined);
/** Throws away every stored file that isn't in `keep` (files of pages that were deleted while the draft wasn't being watched). */
export async function pruneBlobs(keep: Set<string>): Promise<void> {
  const keys = await run<IDBValidKey[]>("readonly", (s) => s.getAllKeys());
  for (const k of keys ?? []) if (typeof k === "string" && !keep.has(k)) await delBlob(k);
}
