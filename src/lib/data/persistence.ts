import type { Batch, CachedDoc, Persistence } from "./client";

const DAY = 86_400_000;
type StoredDoc = CachedDoc & { key: string; uid: string; path: string; saved: number };

function open(gone: () => void): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("fitx-data", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("docs", { keyPath: "key" }).createIndex("uid", "uid");
      request.result.createObjectStore("batches", { keyPath: "id" }).createIndex("uid", "uid");
    };
    // A browser short of space can empty this at any time. The next change then opens a new one.
    request.onsuccess = () => { request.result.onversionchange = () => { request.result.close(); gone(); }; request.result.onclose = gone; resolve(request.result); };
    request.onerror = () => reject(request.error);
  });
}
const done = (tx: IDBTransaction) => new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = tx.onabort = () => reject(tx.error); });
const result = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });

/** Keeps each account's data and unsent changes on this device, apart from every other account's. */
export function browserPersistence(): Persistence {
  let opening: Promise<IDBDatabase> | undefined;
  const database = () => (opening ??= open(() => { opening = undefined; }).catch(error => { opening = undefined; throw error; }));
  return {
    async load(uid) {
      const tx = (await database()).transaction(["docs", "batches"], "readwrite");
      const [docs, batches] = await Promise.all([
        result(tx.objectStore("docs").index("uid").getAll(uid) as IDBRequest<StoredDoc[]>),
        result(tx.objectStore("batches").index("uid").getAll(uid) as IDBRequest<Batch[]>),
      ]);
      const recent = docs.filter(item => item.saved > Date.now() - 60 * DAY);
      for (const item of docs) if (!recent.includes(item)) tx.objectStore("docs").delete(item.key);
      return { docs: recent.map(({ path, data, version }) => [path, { data, version }]), batches: batches.sort((a, b) => a.at - b.at) };
    },
    async saveDocs(uid, docs) {
      const tx = (await database()).transaction("docs", "readwrite"), store = tx.objectStore("docs");
      for (const [path, entry] of docs) if (entry) store.put({ key: `${uid}|${path}`, uid, path, saved: Date.now(), ...entry }); else store.delete(`${uid}|${path}`);
      await done(tx);
    },
    async addBatch(batch) { const tx = (await database()).transaction("batches", "readwrite"); tx.objectStore("batches").put(batch); await done(tx); },
    async removeBatch(id) { const tx = (await database()).transaction("batches", "readwrite"); tx.objectStore("batches").delete(id); await done(tx); },
    async hasBatch(id) { return !!(await result((await database()).transaction("batches").objectStore("batches").getKey(id))); },
  };
}
