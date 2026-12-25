import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Timestamp } from "firebase/firestore";
import * as F from "@/lib/data/api";
import type { Batch, CachedDoc, DataClient, Persistence } from "@/lib/data/client";
import { createDatabase, issuer, type TestDatabase } from "./harness";

let db: TestDatabase;
beforeAll(async () => { db = await createDatabase("fitx_client_test"); });
afterAll(() => db.close());
beforeEach(async () => { await db.clear(); await db.pool.query("insert into fitx.docs (path, parent, id, data) values ('users/ann','users','ann','{\"name\":\"Ann\"}'), ('users/bob','users','bob','{\"name\":\"Bob\"}'), ('users/boss','users','boss','{}'), ('admins/boss','admins','boss','{\"role\":\"admin\"}')"); });

const wait = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));
async function until(check: () => boolean, ms = 4000) { const end = Date.now() + ms; while (!check()) { if (Date.now() > end) throw new Error("Timed out"); await wait(10); } }
const log = (client: DataClient, id: string) => F.doc(client, "users", "ann", "weightLogs", id);
const logs = (client: DataClient) => F.collection(client, "users", "ann", "weightLogs");
function record(ref: F.DocRef | F.QueryRef, meta = false) {
  const seen: { ids: string[]; data: unknown[]; cached: boolean; pending: boolean }[] = [], errors: string[] = [];
  const stop = F.onSnapshot(ref, { includeMetadataChanges: meta }, (snap: F.DocSnapshot | F.QuerySnapshot) => {
    const docs = snap instanceof F.QuerySnapshot ? snap.docs : snap.exists() ? [snap] : [];
    seen.push({ ids: docs.map(item => item.id), data: docs.map(item => item.data()), cached: snap.metadata.fromCache, pending: snap.metadata.hasPendingWrites });
  }, (error: { code: string }) => errors.push(error.code));
  return { seen, errors, stop, last: () => seen.at(-1)! };
}
function memory(): Persistence & { batches: Map<string, Batch>; docs: Map<string, CachedDoc> } {
  const batches = new Map<string, Batch>(), docs = new Map<string, CachedDoc>();
  return {
    batches, docs,
    load: async uid => ({ docs: [...docs].filter(([key]) => key.startsWith(`${uid}|`)).map(([key, value]) => [key.slice(uid.length + 1), value]), batches: [...batches.values()].filter(item => item.uid === uid) }),
    saveDocs: async (uid, items) => { for (const [path, value] of items) if (value) docs.set(`${uid}|${path}`, structuredClone(value)); else docs.delete(`${uid}|${path}`); },
    addBatch: async batch => { batches.set(batch.id, structuredClone(batch)); }, removeBatch: async id => { batches.delete(id); }, hasBatch: async id => batches.has(id),
  };
}

describe("saving and reading", () => {
  it("round-trips every kind of value and keeps times as Timestamps", async () => {
    const ann = await db.client("ann"), when = Timestamp.fromMillis(1_790_000_000_123);
    const value = { text: "R99 “quoted” \\ {\"$now\": true}", number: 82.5, whole: 3, none: null, yes: true, list: [1, { a: when }], map: { deep: { er: "x" } }, when, emoji: "💪" };
    await F.setDoc(log(ann, "a"), value);
    const read = (await F.getDoc(log(await db.client("ann"), "a"))).data()!;
    expect(read).toEqual(value); expect((read.when as Timestamp).toMillis()).toBe(1_790_000_000_123);
  });
  it("merges nested maps, updates dotted fields and removes fields like Firestore", async () => {
    const ann = await db.client("ann"), ref = log(ann, "a"), fresh = async () => (await F.getDoc(log(await db.client("ann"), "a"))).data();
    await F.setDoc(ref, { a: { x: 1, y: 2 }, b: 1, list: [1, 2] });
    await F.setDoc(ref, { a: { y: 3 }, list: [9], c: F.deleteField(), b: F.deleteField() }, { merge: true });
    expect(await fresh()).toEqual({ a: { x: 1, y: 3 }, list: [9] });
    await F.updateDoc(ref, { "a.x": F.deleteField(), "n.m": 5 }); expect(await fresh()).toEqual({ a: { y: 3 }, list: [9], n: { m: 5 } });
    await F.updateDoc(ref, new F.FieldPath("n", "dotted.key"), "v"); expect(((await fresh())!.n as Record<string, unknown>)["dotted.key"]).toBe("v");
    await F.setDoc(ref, { only: true }); expect(await fresh()).toEqual({ only: true });
    await expect(F.updateDoc(log(ann, "missing"), { a: 1 })).rejects.toMatchObject({ code: "not-found" });
    await expect((async () => F.setDoc(ref, { bad: undefined }))()).rejects.toMatchObject({ code: "invalid-argument" });
  });
  it("never calls a record missing because another save landed while it was being read", async () => {
    await F.setDoc(log(await db.client("ann"), "there"), { weight: 80 });
    const phone = await db.client("ann"), transport = (phone as unknown as { transport: { rpc: (name: string, args: Record<string, unknown>) => Promise<unknown> } }).transport, send = transport.rpc.bind(transport); let first = true;
    transport.rpc = async (name, args) => { const answer = await send(name, args); if (name === "fitx_get" && first) { first = false; await F.deleteDoc(log(phone, "other")); } return answer; };
    const read = await F.getDoc(log(phone, "there")); expect(read.exists()).toBe(true); expect(read.data()).toEqual({ weight: 80 });
  });
  it("sorts, limits and pages the same way on the device and on the server", async () => {
    const ann = await db.client("ann"), batch = F.writeBatch(ann);
    for (let i = 0; i < 30; i++) batch.set(log(ann, `d${String(i).padStart(2, "0")}`), { createdAt: Timestamp.fromMillis(1000 * (i % 7)), kind: i % 3 ? "x" : "y", ...(i === 5 ? {} : { score: (i * 7) % 11 }) });
    await batch.commit();
    const specs = [F.query(logs(ann), F.orderBy("createdAt", "desc"), F.orderBy(F.documentId(), "desc"), F.limit(9)), F.query(logs(ann), F.orderBy("score")), F.query(logs(ann), F.where("kind", "==", "y"), F.orderBy("createdAt", "desc")), logs(ann),
      F.query(logs(ann), F.orderBy("createdAt", "desc"), F.orderBy(F.documentId(), "desc"), F.startAfter(Timestamp.fromMillis(4000), "d18"), F.limit(6))];
    const wire = { up: true }, device = await db.client("ann", { wire });
    await F.getDocs(logs(device)); wire.up = false;
    for (const spec of specs) {
      const server = (await F.getDocs(spec)).docs.map(item => item.id), local = (await F.getDocs(new F.QueryRef(device, spec.spec))).docs.map(item => item.id);
      expect(local).toEqual(server); expect(server.length).toBeGreaterThan(0);
    }
    expect((await F.getDocs(specs[1])).size).toBe(29);
    const pages: string[] = []; let cursor: unknown[] | null = null;
    for (;;) { const page: F.QuerySnapshot = await F.getDocs(F.query(logs(ann), F.orderBy("createdAt", "desc"), F.orderBy(F.documentId(), "desc"), ...(cursor ? [F.startAfter(...cursor)] : []), F.limit(4))); if (page.empty) break; pages.push(...page.docs.map(item => item.id)); const last = page.docs.at(-1)!; cursor = [last.data()!.createdAt, last.id]; }
    expect(new Set(pages).size).toBe(30); expect(pages.length).toBe(30);
  });
  it("applies a batch completely or not at all, and puts the screen back when refused", async () => {
    const ann = await db.client("ann"), view = record(logs(ann)); await until(() => view.seen.length === 1);
    const batch = F.writeBatch(ann); batch.set(log(ann, "ok"), { v: 1 }); batch.set(F.doc(ann, "users", "bob", "weightLogs", "no"), { v: 1 });
    const result = batch.commit(); expect(view.last().ids).toEqual(["ok"]);
    await expect(result).rejects.toMatchObject({ code: "permission-denied" });
    expect(view.last().ids).toEqual([]); expect((await F.getDoc(log(await db.client("ann"), "ok"))).exists()).toBe(false);
  });
});

describe("live updates", () => {
  it("shows a save at once, then confirms it, without extra flicker", async () => {
    const wire = { up: true, delay: 60 }, ann = await db.client("ann", { wire }), view = record(logs(ann), true);
    await until(() => view.seen.length === 1); expect(view.last()).toMatchObject({ ids: [], cached: false });
    const saving = F.setDoc(log(ann, "a"), { at: F.serverTimestamp(), v: 1 });
    expect(view.last()).toMatchObject({ ids: ["a"], pending: true, data: [{ at: null, v: 1 }] });
    await saving; await until(() => !view.last().pending); await wait(300);
    expect((view.last().data[0] as { at: Timestamp }).at.toMillis()).toBeGreaterThan(Date.now() - 5000);
    expect(view.seen.length).toBe(3);
  });
  it("reaches other people, covers edits and deletes, and stops when asked", async () => {
    const ann = await db.client("ann"), boss = await db.client("boss"), list = record(logs(boss)), one = record(log(boss, "a"));
    await until(() => list.seen.length > 0 && one.seen.length > 0); await wait(80);
    await F.setDoc(log(ann, "a"), { v: 1 }); await until(() => list.last().ids.length === 1 && one.last().ids.length === 1);
    await F.updateDoc(log(ann, "a"), { v: 2 }); await until(() => JSON.stringify(list.last().data) === '[{"v":2}]' && JSON.stringify(one.last().data) === '[{"v":2}]');
    await F.deleteDoc(log(ann, "a")); await until(() => !list.last().ids.length && !one.last().ids.length);
    list.stop(); const count = list.seen.length; await F.setDoc(log(ann, "b"), { v: 1 }); await wait(200); expect(list.seen.length).toBe(count);
  });
  it("only downloads what changed", async () => {
    const ann = await db.client("ann"), batch = F.writeBatch(ann); for (let i = 0; i < 40; i++) batch.set(log(ann, `d${i}`), { v: i }); await batch.commit();
    const replies = await db.call("ann", "fitx_query", { parent: "users/ann/weightLogs" }), newest = Math.max(...replies.docs.map((row: [string, number]) => row[1]));
    await F.setDoc(log(ann, "d3"), { v: 99 });
    const next = await db.call("ann", "fitx_query", { parent: "users/ann/weightLogs", since: newest });
    expect(next.docs.length).toBe(40); expect(next.docs.filter((row: unknown[]) => row.length === 3)).toEqual([["d3", expect.any(Number), { v: 99 }]]);
  });
  it("reports lost access instead of showing old data as current", async () => {
    const boss = await db.client("boss"), view = record(F.collection(boss, "users")); await until(() => view.last()?.ids.length === 3);
    await db.pool.query("delete from fitx.docs where path = 'admins/boss'"); await F.setDoc(F.doc(await db.client("ann"), "users", "ann"), { name: "New" }, { merge: true });
    await until(() => view.errors.length === 1); expect(view.errors).toEqual(["permission-denied"]);
  });
  it("asks for permission again when a view is closed and reopened", async () => {
    const boss = await db.client("boss"), first = record(F.doc(boss, "users", "ann"), true); await until(() => first.last()?.cached === false);
    first.stop(); await db.pool.query("delete from fitx.docs where path = 'admins/boss'");
    const second = record(F.doc(boss, "users", "ann"), true); await until(() => second.errors.length === 1);
    expect(second.seen.every(item => item.cached)).toBe(true); expect(second.errors).toEqual(["permission-denied"]);
  });
  it("keeps up with many people writing at once", async () => {
    const people = await Promise.all(Array.from({ length: 6 }, () => db.client("ann"))), views = people.map(person => record(logs(person))); await until(() => views.every(view => view.seen.length > 0)); await wait(60);
    await Promise.all(people.flatMap((person, p) => Array.from({ length: 15 }, (_, i) => F.setDoc(log(person, `p${p}-${i}`), { p, i }))));
    await until(() => views.every(view => view.last().ids.length === 90), 15000);
    expect(new Set(views.map(view => view.last().ids.join())).size).toBe(1);
  });
});

describe("offline", () => {
  it("keeps working without a connection and sends everything on return, once", async () => {
    const wire: { up: boolean; calls: string[] } = { up: true, calls: [] }, ann = await db.client("ann", { wire }), view = record(logs(ann), true); await until(() => view.seen.length === 1);
    ann.setNetwork(false); wire.up = false; expect(view.last().cached).toBe(true);
    let settled = 0; const saves = [F.setDoc(log(ann, "a"), { v: 1 }), F.updateDoc(log(ann, "a"), { v: 2 }), F.setDoc(log(ann, "b"), { v: 1 }), F.deleteDoc(log(ann, "b"))].map(save => save.then(() => { settled++; }));
    expect(view.last()).toMatchObject({ ids: ["a"], pending: true, data: [{ v: 2 }] }); await wait(80); expect(settled).toBe(0);
    wire.up = true; ann.setNetwork(true); await Promise.all(saves); await until(() => !view.last().cached && !view.last().pending);
    expect((await F.getDocs(logs(await db.client("ann")))).docs.map(item => item.data())).toEqual([{ v: 2 }]); expect(wire.calls.filter(name => name === "fitx_commit").length).toBe(4);
  });
  it("survives closing the app with unsent changes", async () => {
    const disk = memory(), wire = { up: true }, first = await db.client("ann", { wire, persistence: disk });
    await F.setDoc(log(first, "old"), { v: 1 }); wire.up = false; first.setNetwork(false);
    void F.setDoc(log(first, "new"), { v: 2, at: F.serverTimestamp() }); await wait(20); first.closeAll(); expect(disk.batches.size).toBe(1);
    const dead = { up: false }, second = await db.client("ann", { wire: dead, persistence: disk }), view = record(logs(second)); await until(() => view.seen.length > 0);
    expect(view.last().ids).toEqual(["new", "old"]);
    dead.up = true; second.resync(); await until(() => disk.batches.size === 0);
    expect((await F.getDocs(logs(await db.client("ann")))).size).toBe(2);
    const other = await db.client("bob", { persistence: disk }); expect((await F.getDocs(F.collection(other, "users", "bob", "weightLogs"))).size).toBe(0);
  });
  it("does not apply a save twice when the reply gets lost", async () => {
    const id = crypto.randomUUID(), args = { commit_id: id, writes: [{ op: "set", path: "users/ann/weightLogs/a", data: { v: 1 } }] };
    await db.call("ann", "fitx_commit", args); await F.updateDoc(log(await db.client("ann"), "a"), { v: 2 });
    expect(await db.call("ann", "fitx_commit", args)).toMatchObject({ repeat: true }); expect((await F.getDoc(log(await db.client("ann"), "a"))).data()).toEqual({ v: 2 });
    await expect(db.call("bob", "fitx_commit", args)).rejects.toMatchObject({ code: "permission-denied" });
  });
  it("says so when something was never loaded, and recovers by itself after a dropped connection", async () => {
    const wire = { up: false }, ann = await db.client("ann", { wire }); await expect(F.getDoc(log(ann, "x"))).rejects.toMatchObject({ code: "unavailable" });
    const view = record(logs(ann), true); await until(() => view.seen.length === 1); expect(view.last().cached).toBe(true);
    await F.setDoc(log(await db.client("ann"), "z"), { v: 1 }); wire.up = true; await until(() => view.last().ids.length === 1 && !view.last().cached, 8000);
  });
});

describe("changing accounts", () => {
  it("waits for the new sign-in instead of refusing what happens straight after it", async () => {
    const client = await db.client("ann"); await client.setUser(null);
    client.hold();
    const save = F.setDoc(log(client, "first"), { v: 1 }), read = F.getDoc(log(client, "first")), view = record(logs(client));
    let settled = 0; void save.then(() => settled++, () => settled++); void read.then(() => settled++, () => settled++);
    await wait(80); expect(settled).toBe(0); expect(view.errors).toEqual([]);
    await client.setUser("ann"); await save; expect((await read).metadata).toBeTruthy();
    expect((await F.getDoc(log(await db.client("ann"), "first"))).data()).toEqual({ v: 1 });
    await until(() => view.last()?.ids.includes("first") && !view.last().pending);
  });
  it("leaves nothing hanging when the account changes twice in a row", async () => {
    const client = await db.client("ann", { persistence: memory() });
    const first = client.setUser("bob"), read = F.getDoc(log(client, "x")); void client.setUser("ann"); await first;
    await Promise.race([read, wait(2000).then(() => { throw new Error("still waiting"); })]);
    client.hold(); client.hold(); const save = F.setDoc(log(client, "y"), { v: 2 }); await client.setUser("ann"); await save;
  });
  it("never sends one person's waiting changes as someone else", async () => {
    const wire = { up: true }, disk = memory(), client = await db.client("ann", { wire, persistence: disk });
    wire.up = false; void F.setDoc(log(client, "mine"), { v: 1 }).catch(() => {}); await wait(30);
    client.hold(); wire.up = true; client.resync(); await wait(120);
    expect(disk.batches.size).toBe(1); expect((await F.getDoc(log(await db.client("ann"), "mine"))).exists()).toBe(false);
  });
});

describe("transactions", () => {
  it("retries when someone else got there first, so no change is lost", async () => {
    await F.setDoc(log(await db.client("ann"), "n"), { n: 0 });
    const people = await Promise.all(Array.from({ length: 4 }, () => db.client("ann")));
    await Promise.all(people.map(person => F.runTransaction(person, async tx => { const now = await tx.get(log(person, "n")); await wait(5); tx.update(log(person, "n"), { n: (now.data()!.n as number) + 1 }); })));
    expect((await F.getDoc(log(people[0], "n"))).data()).toEqual({ n: 4 });
  });
  it("passes on errors, saves nothing, and fails cleanly offline", async () => {
    const ann = await db.client("ann"); await expect(F.runTransaction(ann, async tx => { tx.set(log(ann, "q"), { v: 1 }); throw new Error("conflict"); })).rejects.toThrow("conflict");
    expect((await F.getDoc(log(ann, "q"))).exists()).toBe(false); ann.setNetwork(false); await expect(F.runTransaction(ann, async tx => tx.get(log(ann, "q")))).rejects.toMatchObject({ code: "unavailable" });
  });
});

describe("attacks on the database itself", () => {
  const as = async (role: string, sql: string, values: unknown[] = []) => { const c = await db.pool.connect(); try { await c.query("begin"); await c.query(`set local role ${role}`); return await c.query(sql, values); } finally { await c.query("rollback"); c.release(); } };
  it("gives the public roles no way in except the three functions", async () => {
    for (const role of ["anon", "authenticated"]) for (const sql of ["select * from fitx.docs", "insert into fitx.docs (path,parent,id,data) values ('admins/x','admins','x','{}')", "select fitx.get('users/ann')", "select fitx.channel('users/ann')", "select value from fitx.config", "select nextval('fitx.version_seq')", "select * from fitx.applied_commits"]) await expect(as(role, sql)).rejects.toThrow(/permission denied/);
  });
  it("ignores tokens from other Firebase projects and people who are signed out", async () => {
    const args = { paths: ["users/ann"] };
    expect(await db.call(null, "fitx_get", args, { iss: "https://securetoken.google.com/evil", sub: "ann" })).toEqual([{ path: "users/ann", denied: true }]);
    expect(await db.call(null, "fitx_get", args, { sub: "ann" })).toEqual([{ path: "users/ann", denied: true }]); expect(await db.call(null, "fitx_get", args)).toEqual([{ path: "users/ann", denied: true }]);
    expect(await db.call("ann", "fitx_get", args, { iss: issuer, sub: "ann" })).toMatchObject([{ data: { name: "Ann" } }]);
  });
  it("rejects injection, forged times, bad paths and unknown collections", async () => {
    for (const args of [{ parent: "users/ann/weightLogs", filters: [["a' or '1'='1", "==", 1]] }, { parent: "users/ann/weightLogs", ordering: [["x; drop table fitx.docs", "asc"]] }]) await expect(db.call("ann", "fitx_query", args)).rejects.toMatchObject({ code: "invalid-argument" });
    const evil = "'; drop table fitx.docs; --"; expect((await db.call("ann", "fitx_query", { parent: "users/ann/weightLogs", filters: [["v", "==", evil], ["memberId", "==", evil]], ordering: [["v", "asc"]], after_values: [evil], max_rows: 5 })).docs).toEqual([]);
    const save = (path: string, data: object) => db.call("ann", "fitx_commit", { commit_id: crypto.randomUUID(), writes: [{ op: "set", path, data }] });
    for (const path of ["admins/ann", "secrets/x", "users/bob/weightLogs/x", "siteSettings/access", "memberAccess/ann"]) await expect(save(path, { role: "admin", plan: "pro" })).rejects.toMatchObject({ code: "permission-denied" });
    for (const path of ["users", "users/ann/weightLogs", "users//x", "/x", ""]) await expect(save(path, {})).rejects.toMatchObject({ code: "invalid-argument" });
    await expect(db.call("ann", "fitx_query", { parent: "users/bob/weightLogs" })).rejects.toMatchObject({ code: "permission-denied" }); await expect(db.call("ann", "fitx_query", { parent: "users" })).rejects.toMatchObject({ code: "permission-denied" });
    expect(Number((await db.pool.query("select count(*) from fitx.docs")).rows[0].count)).toBe(4);
  });
  it("does not let a refused save reveal or change anything, or share live channels", async () => {
    const bob = await db.client("bob"); await expect(F.updateDoc(F.doc(bob, "users", "ann"), { name: "x" })).rejects.toMatchObject({ code: "permission-denied" }); expect((await db.pool.query("select data->>'name' n from fitx.docs where path='users/ann'")).rows[0].n).toBe("Ann");
    const [mine] = await db.call("ann", "fitx_get", { paths: ["users/ann"] }), [theirs] = await db.call("bob", "fitx_get", { paths: ["users/ann"] }); expect(mine.channel).toMatch(/^fx-[0-9a-f]{40}$/); expect(theirs).toEqual({ path: "users/ann", denied: true });
  });
});
