import type { FirebaseApp } from "firebase/app";
import type { Auth } from "firebase/auth";
import type { Write } from "./values";

/**
 * Firebase still guards photo storage, push notifications and food search, and it looks up roles and plans in
 * Firestore. These few records change rarely, so each change is copied there right after PostgreSQL accepts it,
 * under the same person's sign-in and Firestore's own rules.
 */
const MIRRORED = /^(admins\/[^/]+|users\/[^/]+\/adminInvites\/[^/]+|memberAccess\/[^/]+|siteSettings\/access)$/;
const KEY = "fitx-permission-mirror:v1";
type Job = { uid: string; writes: Write[] };
const read = (): Job[] => { try { return JSON.parse(localStorage.getItem(KEY) || "[]") as Job[]; } catch { return []; } };
const save = (jobs: Job[]) => { try { if (jobs.length) localStorage.setItem(KEY, JSON.stringify(jobs.slice(-50))); else localStorage.removeItem(KEY); } catch { /* retried only while this page is open */ } };
export const isMirrored = (path: string) => MIRRORED.test(path);

export function permissionMirror(app: FirebaseApp, auth: Auth) {
  let running: Promise<void> = Promise.resolve();
  async function copy(writes: Write[]) {
    const { doc, FieldPath, getFirestore, serverTimestamp, Timestamp, writeBatch, deleteField } = await import("firebase/firestore");
    const { isWireNow, isWireTime } = await import("./values");
    const value = (item: unknown): unknown => {
      if (Array.isArray(item)) return item.map(value);
      if (typeof item !== "object" || item === null) return item;
      if (isWireNow(item as never)) return serverTimestamp();
      if (isWireTime(item as never)) return Timestamp.fromMillis((item as { $ts: number }).$ts / 1000);
      return Object.fromEntries(Object.entries(item).map(([key, child]) => [key, value(child)]));
    };
    const db = getFirestore(app), batch = writeBatch(db);
    for (const write of writes) {
      const ref = doc(db, write.path);
      if (write.op === "delete") batch.delete(ref);
      else if (write.op === "set") batch.set(ref, value(write.data) as Record<string, unknown>);
      else if (write.op !== "check") {
        const pairs = write.fields.map(([path, item]) => [path, item === undefined ? deleteField() : value(item)] as const);
        if (write.op === "update") {
          const [[firstPath, firstValue], ...rest] = pairs;
          batch.update(ref, new FieldPath(...firstPath), firstValue, ...rest.flatMap(([path, item]) => [new FieldPath(...path), item]));
        } else {
          const data: Record<string, unknown> = {};
          for (const [path, item] of pairs) path.reduce((target, key, index) => (target[key] = index === path.length - 1 ? item : target[key] ?? {}) as Record<string, unknown>, data);
          batch.set(ref, data, { mergeFields: pairs.map(([path]) => new FieldPath(...path)) });
        }
      }
    }
    await batch.commit();
  }
  function retry() {
    running = running.then(async () => {
      const uid = auth.currentUser?.uid;
      for (const job of read().filter(item => item.uid === uid)) {
        try { await copy(job.writes); } catch (error) {
          // Refused for good means someone changed it since; anything else is worth another try later.
          // Signing out part-way also reads as a refusal, so that one waits for the next sign-in too.
          if ((error as { code?: string }).code !== "permission-denied" || auth.currentUser?.uid !== uid) return;
          console.warn("[permissions] copy to Firebase was refused");
        }
        save(read().filter(item => JSON.stringify(item) !== JSON.stringify(job)));
      }
    });
    return running;
  }
  return {
    retry,
    saved(writes: Write[]) {
      const relevant = writes.filter(write => isMirrored(write.path)), uid = auth.currentUser?.uid;
      if (!relevant.length || !uid) return;
      save([...read(), { uid, writes: relevant }]);
      void retry();
    },
  };
}
