import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { createDatabase, type TestDatabase } from "./harness";

let db: TestDatabase;
beforeAll(async () => { db = await createDatabase("fitx_notices_test"); });
afterAll(() => db.close());
const add = (path: string, data: object) => db.pool.query("insert into fitx.docs (path, parent, id, data) values ($1, regexp_replace($1, '/[^/]+$', ''), regexp_replace($1, '^.*/', ''), $2) on conflict (path) do update set data = excluded.data", [path, JSON.stringify(data)]);
const DAY = 864e5, ts = (ago = 0) => ({ $ts: (Date.now() - ago) * 1000 }), social = (who: string, name: string, args: object = {}) => db.call(who, `fitx_social_${name}`, args as Record<string, unknown>);
const today = async () => (await db.pool.query("select (now() at time zone 'Africa/Johannesburg')::date::text as day, trim(to_char((now() at time zone 'Africa/Johannesburg')::date, 'Dy')) as name, ((now() at time zone 'Africa/Johannesburg')::date - (extract(isodow from now() at time zone 'Africa/Johannesburg')::int + 1))::text as saturday")).rows[0];
const list = async (who = "ann") => await db.call(who, "fitx_notices", { p_today: (await today()).day }) as any[];
const what = async (who = "ann") => (await list(who)).map(item => item.what).sort();
beforeEach(async () => {
  await db.clear(); await db.pool.query("truncate fitx.people, fitx.erased cascade"); await add("siteSettings/access", { features: { community: { mode: "free" }, recipes: { mode: "premium", requiredPlan: "plus" } } });
  for (const uid of ["ann", "ben", "cat"]) { await add(`users/${uid}`, { name: uid }); await social(uid, "join", { p_name: uid.toUpperCase() }); }
});
it("tells someone about their own posts, once for all the cheers, and never about people they blocked", async () => {
  const id = randomUUID(); await social("ann", "post", { p_id: id, p_kind: "post", p_body: "Hello" }); expect(await list()).toEqual([]);
  await social("ann", "cheer", { p_post: id, p_on: true }); expect(await list()).toEqual([]);
  await social("ben", "cheer", { p_post: id, p_on: true }); const [one] = await list(); expect(one).toMatchObject({ what: "cheer", count: 1, by: { name: "BEN" }, post: id });
  await social("cat", "cheer", { p_post: id, p_on: true }); const [both] = await list(); expect(both.count).toBe(2); expect(both.id).not.toBe(one.id);
  await social("ben", "comment", { p_id: randomUUID(), p_post: id, p_body: "Nice" }); await social("ben", "follow", { p_person: "ann", p_on: true }); expect(await what()).toEqual(["cheer", "comment", "follow"]); expect(await list("ben")).toEqual([]); expect(await list("cat")).toEqual([]);
  await social("ann", "block", { p_person: "ben", p_on: true }); expect(await what()).toEqual(["cheer"]); expect((await list())[0].count).toBe(1);
});
it("says what is planned today until it's done", async () => {
  const day = await today(); await add("users/ann/workoutPlans/p", { name: "Push day", days: [day.name], exercises: [{}, {}] }); await add("users/ann/workoutPlans/q", { name: "Another day", days: [] }); expect(await list()).toMatchObject([{ what: "plan", title: "Push day", count: 2 }]);
  await add("users/ann/workoutLogs/l", { date: ts(), duration: 60 }); expect(await what()).not.toContain("plan");
  await add("users/ben/workoutPlans/p", { name: "Booked", days: [] }); await add("users/ben/calendarEntries/e", { date: day.day, planId: "p", completed: false }); expect(await list("ben")).toMatchObject([{ title: "Booked" }]); await add("users/ben/calendarEntries/e", { date: day.day, planId: "p", completed: true }); expect(await list("ben")).toEqual([]);
});
it("adds up last week, and shows records only to those who have them", async () => {
  const noon = Date.parse(`${(await today()).saturday}T12:00:00+02:00`) * 1000; for (const id of ["a", "b"]) await add(`users/ann/workoutLogs/${id}`, { date: { $ts: noon }, duration: 1800, ...(id === "b" ? { run: { distance: 5000 } } : {}) });
  expect((await list()).find(item => item.what === "week")).toMatchObject({ count: 2, minutes: 60, metres: 5000 });
  await add("users/ann/personalRecords/r", { exerciseName: "Bench", value: 80, unit: "kg", date: ts() }); expect((await list()).find(item => item.what === "record")).toMatchObject({ title: "Bench", value: 80 });
  await add("siteSettings/access", { features: { records: { mode: "premium", requiredPlan: "plus" } } }); expect(await what()).not.toContain("record");
});
it("passes on support, the coach and news, and nothing meant for someone else", async () => {
  await add("supportTickets/t", { userId: "ann", subject: "Help" }); await add("supportTickets/t/messages/1", { authorId: "ann", body: "Hi", createdAt: ts(9000) }); expect(await list()).toEqual([]);
  await add("supportTickets/t/messages/2", { authorId: "boss", body: "Try this", createdAt: ts(5000) }); expect(await list()).toMatchObject([{ what: "support", title: "Help", text: "Try this" }]); expect(await list("ben")).toEqual([]);
  await add("supportTickets/t/messages/3", { authorId: "ann", body: "Thanks", createdAt: ts(1000) }); expect(await list()).toEqual([]);
  await add("coachAssignments/a", { memberId: "ann", coachId: "x", coachName: "Zara", status: "active" }); await add("coachAssignments/a/programmes/g", { title: "Legs", kind: "workout", status: "published", createdAt: ts(1000) }); await add("coachAssignments/a/programmes/h", { title: "Gone", kind: "workout", status: "withdrawn", createdAt: ts(1000) });
  expect(await list()).toMatchObject([{ what: "coach", title: "Legs", name: "Zara" }]); await add("coachAssignments/a", { memberId: "ann", status: "archived" }); expect(await list()).toEqual([]);
  await add("announcements/n", { title: "News", audience: "all", createdAt: ts(1000) }); await add("announcements/s", { title: "Secret", audience: "admins", createdAt: ts(1000) }); await add("announcements/o", { title: "Old", audience: "all", createdAt: ts(70 * DAY) }); expect((await list("ben")).map(item => item.title)).toEqual(["News"]);
  await add("admins/boss", { role: "admin" }); await add("users/boss", {}); expect((await list("boss")).map(item => item.title).sort()).toEqual(["News", "Secret"]);
});
it("warns before the trial ends, says when it has, and keeps strangers out", async () => {
  const trial = (ago: number) => add("memberAccess/ann", { plan: "free", features: [], expiresAt: null, trialStartedAt: ts(ago * DAY) });
  await trial(5); expect(await list()).toEqual([]); await trial(12); expect(await what()).toEqual(["trial_soon"]); await trial(15); expect(await what()).toEqual(["trial_over"]); await trial(60); expect(await list()).toEqual([]);
  await trial(12); await add("siteSettings/access", { features: {} }); expect(await list()).toEqual([]);
  await expect(db.call(null, "fitx_notices", { p_today: "2026-12-31" })).rejects.toMatchObject({ code: "permission-denied" }); await add("users/ann", { suspended: true }); await expect(list()).rejects.toMatchObject({ code: "permission-denied" });
});
