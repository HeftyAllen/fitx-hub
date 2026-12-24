import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { createDatabase, type TestDatabase } from "./harness";

let db: TestDatabase;
beforeAll(async () => { db = await createDatabase("fitx_social_test"); });
afterAll(() => db.close());
const add = (path: string, data: object) => db.pool.query("insert into fitx.docs (path, parent, id, data) values ($1, regexp_replace($1, '/[^/]+$', ''), regexp_replace($1, '^.*/', ''), $2) on conflict (path) do update set data = excluded.data", [path, JSON.stringify(data)]);
const access = (mode: string) => add("siteSettings/access", { features: { community: { mode, requiredPlan: "pro" } } });
const ask = (who: string | null, name: string, args: Record<string, unknown> = {}) => db.call(who, `fitx_social_${name}`, args) as Promise<any>;
const photo = (uid: string) => `https://firebasestorage.googleapis.com/v0/b/fit-x-journey.firebasestorage.app/o/users%2F${uid}%2Fcommunity%2Fa.jpg?alt=media&token=1`;
const share = async (who: string, body = "Hello", more: object = {}) => { const id = randomUUID(); await ask(who, "post", { p_id: id, p_kind: "post", p_body: body, ...more }); return id; };
const bodies = async (who: string, args: object = {}) => (await ask(who, "feed", { ...args })).map((post: any) => post.body);
const no = { code: "permission-denied" }, bad = { code: "invalid-argument" }, gone = { code: "not-found" };

beforeEach(async () => {
  await db.clear(); await db.pool.query("truncate fitx.people, fitx.reports, fitx.prices, fitx.erased cascade"); await access("premium");
  for (const uid of ["ann", "ben", "cat", "mod"]) { await add(`users/${uid}`, { name: uid }); if (uid !== "mod") await ask(uid, "join", { p_name: uid.toUpperCase() }); }
  await add("admins/mod", { role: "moderator" });
});

it("is open on every plan, but only after joining and only while it is switched on", async () => {
  expect(await ask("ann", "me")).toMatchObject({ open: true, joined: true, name: "ANN", unseen: 0 });
  await add("users/new", {}); expect(await ask("new", "me")).toEqual({ open: true, joined: false }); await expect(ask("new", "feed")).rejects.toMatchObject(no); await expect(ask(null, "feed")).rejects.toMatchObject(no);
  await access("disabled"); expect(await ask("ann", "me")).toEqual({ open: false }); await expect(ask("ann", "feed")).rejects.toMatchObject(no); await expect(share("ann")).rejects.toMatchObject(no);
  await access("free"); await add("users/ann", { suspended: true }); await expect(share("ann")).rejects.toMatchObject(no);
});
it("shares posts once, newest first, and pages through them", async () => {
  const id = randomUUID(); for (let i = 0; i < 2; i++) await ask("ann", "post", { p_id: id, p_kind: "post", p_body: "Once" });
  for (let i = 0; i < 17; i++) await share("ben", `b${i}`);
  const first = await ask("cat", "feed"); expect(first).toHaveLength(15); expect(first[0].body).toBe("b16");
  const rest = await ask("cat", "feed", { p_before: first.at(-1).at }); expect(rest.map((post: any) => post.body)).toEqual(["b1", "b0", "Once"]);
  expect(await bodies("cat", { p_person: "ann" })).toEqual(["Once"]); await ask("cat", "follow", { p_person: "ann", p_on: true }); expect(await bodies("cat", { p_tab: "following" })).toEqual(["Once"]);
});
it("only accepts the person's own photos and sensible details", async () => {
  await share("ann", "", { p_photos: [photo("ann")] });
  for (const url of [photo("ben"), "https://evil.test/a.jpg", "https://evil.test/https://firebasestorage.googleapis.com/v0/b/x/o/users%2Fann%2Fa.jpg", "javascript:1"]) await expect(share("ann", "x", { p_photos: [url] })).rejects.toMatchObject(bad);
  await share("ann", "", { p_kind: "workout", p_details: JSON.stringify({ title: "Legs", minutes: 40, volumeKg: 2300.5 }) });
  for (const details of [{ weight: 80 }, { title: "" }, { minutes: "40" }, { minutes: -1 }]) await expect(share("ann", "x", { p_kind: "workout", p_details: JSON.stringify(details) })).rejects.toMatchObject(bad);
  await expect(share("ann", "  ")).rejects.toMatchObject(bad); await expect(share("ann", "x".repeat(1001))).rejects.toMatchObject(bad);
});
it("counts cheers and comments, and tells the writer", async () => {
  const id = await share("ann"); for (let i = 0; i < 2; i++) await ask("ben", "cheer", { p_post: id, p_on: true });
  const comment = randomUUID(); await ask("ben", "comment", { p_id: comment, p_post: id, p_body: " Nice " }); await ask("cat", "follow", { p_person: "ann", p_on: true });
  expect((await ask("ben", "feed"))[0]).toMatchObject({ cheers: 1, cheered: true, comments: 1, mine: false }); expect((await ask("ann", "me")).unseen).toBe(3);
  expect((await ask("ann", "news")).map((item: any) => item.what).sort()).toEqual(["cheer", "comment", "follow"]); expect((await ask("ann", "me")).unseen).toBe(0);
  expect((await ask("cat", "comments", { p_post: id }))[0]).toMatchObject({ body: "Nice", by: { name: "BEN" } });
  await expect(ask("cat", "remove", { p_post: id, p_comment: comment })).rejects.toMatchObject(no); await ask("ann", "remove", { p_post: id, p_comment: comment });
  await expect(ask("ben", "remove", { p_post: id })).rejects.toMatchObject(no); await ask("ann", "remove", { p_post: id }); expect(await bodies("ben")).toEqual([]);
});
it("keeps blocked people apart in both directions", async () => {
  const id = await share("ann"); await ask("ben", "follow", { p_person: "ann", p_on: true }); await ask("ann", "block", { p_person: "ben", p_on: true });
  expect(await bodies("ben")).toEqual([]); for (const [name, args] of [["person", { p_person: "ann" }], ["comments", { p_post: id }], ["cheer", { p_post: id, p_on: true }], ["follow", { p_person: "ann", p_on: true }]] as const) await expect(ask("ben", name, args)).rejects.toMatchObject(gone);
  expect((await ask("ann", "people")).map((item: any) => item.uid)).toEqual(["cat"]); expect((await ask("ann", "blocked"))[0].uid).toBe("ben");
  await ask("ann", "block", { p_person: "ben", p_on: false }); expect(await bodies("ben")).toEqual(["Hello"]);
});
it("lets moderators hide what was reported", async () => {
  const id = await share("ann", "Rude"); for (const who of ["ben", "ben", "cat"]) await ask(who, "report", { p_post: id, p_reason: "Unkind" });
  await expect(ask("ben", "reports")).rejects.toMatchObject(no); const reports = await ask("mod", "reports"); expect(reports).toHaveLength(2); expect(reports[0]).toMatchObject({ body: "Rude", by: { name: "ANN" } });
  await expect(ask("ben", "resolve", { p_report: reports[0].id, p_hide: true })).rejects.toMatchObject(no); await ask("mod", "resolve", { p_report: reports[0].id, p_hide: true });
  expect(await bodies("ben")).toEqual([]); expect(await ask("mod", "reports")).toEqual([]);
});
it("puts only people who asked to be there on the weekly board", async () => {
  const now = { $ts: Date.now() * 1000 }; for (const uid of ["ann", "ben"]) { await add(`users/${uid}/workoutLogs/1`, { date: now }); await add(`users/${uid}/workoutLogs/2`, { date: { $ts: (Date.now() - 8 * 864e5) * 1000 } }); }
  await ask("ann", "join", { p_name: "Ann", p_weekly: true }); expect(await ask("cat", "week")).toEqual([{ uid: "ann", name: "Ann", photo: "", workouts: 1, me: false }]);
});
it("finds people by name without treating symbols as wildcards", async () => {
  expect((await ask("ann", "people", { p_query: "be" })).map((item: any) => item.uid)).toEqual(["ben"]); expect(await ask("ann", "people", { p_query: "%" })).toEqual([]); expect(await ask("ann", "people", { p_query: "_" })).toEqual([]);
});
it("removes everything someone shared when they leave or delete their account", async () => {
  const id = await share("ann"); await ask("ben", "comment", { p_id: randomUUID(), p_post: id, p_body: "Hi" }); const other = await share("cat"); await ask("ben", "comment", { p_id: randomUUID(), p_post: other, p_body: "Hey" });
  await ask("ann", "leave"); expect(await bodies("cat")).toEqual(["Hello"]);
  await add("admins/boss", { role: "admin" }); await add("siteSettings/access", { features: { community: { mode: "free" } } }); await db.call("ben", "fitx_price_save", { p_key: "milk|2 l", p_price: 30 }); await db.call("ben", "fitx_erase_member", { p_uid: "ben" });
  expect(await ask("cat", "comments", { p_post: other })).toEqual([]); expect((await db.pool.query("select count(*)::int n from fitx.prices")).rows[0].n).toBe(0);
});
it("shows a shared price only once three people have paid it", async () => {
  const key = "clover milk|2 l", prices = (who: string) => db.call(who, "fitx_prices", { p_keys: [key] }) as Promise<any>;
  await db.call("ann", "fitx_price_save", { p_key: key, p_price: 34.99, p_store: "Checkers" }); await db.call("ben", "fitx_price_save", { p_key: key, p_price: 300 });
  expect((await prices("ann"))[key]).toMatchObject({ mine: 34.99, store: "Checkers", people: 2 }); expect((await prices("cat"))[key]).toEqual({ people: 2 });
  await db.call("cat", "fitx_price_save", { p_key: key, p_price: 36 }); expect((await prices("mod"))[key]).toEqual({ typical: 36, people: 3 });
  for (const price of [0, -5, 999999]) await expect(db.call("ann", "fitx_price_save", { p_key: key, p_price: price })).rejects.toMatchObject(bad); await expect(db.call(null, "fitx_prices", { p_keys: [key] })).rejects.toMatchObject(no);
});
it("keeps the tables themselves closed", async () => {
  const { rows } = await db.pool.query("select t, has_table_privilege('authenticated', 'fitx.' || t, 'select') open from unnest(array['people','posts','cheers','comments','follows','blocks','reports','prices']) t"); expect(rows.filter(row => row.open)).toEqual([]);
});
