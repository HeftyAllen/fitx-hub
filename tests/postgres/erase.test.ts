import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { createDatabase, type TestDatabase } from "./harness";

let db: TestDatabase;
beforeAll(async () => { db = await createDatabase("fitx_erase_test"); });
afterAll(() => db.close());
const add = (path: string, data: object) => db.pool.query("insert into fitx.docs (path, parent, id, data) values ($1, regexp_replace($1, '/[^/]+$', ''), regexp_replace($1, '^.*/', ''), $2)", [path, JSON.stringify(data)]);
const paths = async () => (await db.pool.query("select path from fitx.docs where parent <> 'activityLogs' order by path")).rows.map(row => row.path);
const trail = async () => (await db.pool.query("select data from fitx.docs where parent = 'activityLogs'")).rows.map(row => row.data);

beforeEach(async () => {
  await db.clear(); await db.pool.query("truncate fitx.erased");
  await add("admins/boss", { role: "admin" }); await add("users/boss", { name: "Boss" });
  for (const uid of ["ann", "ann2"]) {
    await add(`users/${uid}`, { name: uid }); await add(`users/${uid}/profile/data`, { weight: "80" }); await add(`users/${uid}/weightLogs/w1`, { weight: 80 });
    await add(`memberAccess/${uid}`, { plan: "free" }); await add(`supportTickets/t-${uid}`, { userId: uid }); await add(`supportTickets/t-${uid}/messages/m1`, { authorId: "boss", body: "Hi" });
    await add(`coachAssignments/c-${uid}`, { memberId: uid, coachId: "boss" }); await add(`coachAssignments/c-${uid}/checkIns/n1`, { body: "note" });
    await add(`communityGroups/g/members/${uid}`, { name: uid }); await add(`communityGroups/g/messages/${uid}`, { senderId: uid, text: "hello" }); await add(`communityGroups/g/responses/a_${uid}`, { userId: uid, feedback: "nice" }); await add(`communityMemberships/${uid}/groups/g`, { groupId: "g" });
    await add(`activityLogs/l-${uid}`, { userId: uid, userEmail: `${uid}@x.test`, action: "auth.login" });
  }
});

it("removes everything about the person and nothing about anyone else", async () => {
  expect(await db.call("ann", "fitx_erase_member", { p_uid: "ann" })).toBe(13);
  const left = await paths();
  expect(left.filter(path => /(^|[/_-])ann(\/|$)/.test(path))).toEqual([]);
  expect(left.filter(path => path.includes("ann2"))).toHaveLength(12); expect(left).toContain("users/boss");
  const log = await trail(); expect(log).toHaveLength(2); expect(JSON.stringify(log)).not.toContain("ann@x.test"); expect(log.some(row => row.action === "account.delete")).toBe(true);
});
it("lets only the person or a full admin do it", async () => {
  for (const [who, target] of [[null, "ann"], ["ann2", "ann"], ["ann", "boss"], ["boss", ""], ["boss", "ann/profile"]] as const) await expect(db.call(who, "fitx_erase_member", { p_uid: target })).rejects.toMatchObject({ code: "permission-denied" });
  await add("admins/mod", { role: "moderator" }); await expect(db.call("mod", "fitx_erase_member", { p_uid: "ann" })).rejects.toMatchObject({ code: "permission-denied" });
  expect(await db.call("boss", "fitx_erase_member", { p_uid: "ann" })).toBe(13);
});
it("can check first without deleting anything", async () => {
  const before = await paths(); expect(await db.call("ann", "fitx_erase_member", { p_uid: "ann", p_check: true })).toBe(0); expect(await paths()).toEqual(before);
  await expect(db.call("boss", "fitx_erase_member", { p_uid: "boss", p_check: true })).rejects.toThrow("Make someone else an administrator first");
});
it("keeps the last administrator", async () => {
  await expect(db.call("boss", "fitx_erase_member", { p_uid: "boss" })).rejects.toThrow("Make someone else an administrator first");
  await add("admins/second", { role: "admin" }); expect(await db.call("boss", "fitx_erase_member", { p_uid: "boss" })).toBe(2);
});
it("does not bring an erased person's old records back", async () => {
  await db.call("boss", "fitx_erase_member", { p_uid: "ann" });
  expect(await db.call("ann", "fitx_bring_own", { rows: [{ path: "users/ann/profile/data", data: { weight: "80" } }] })).toBe(false);
  expect(await db.call("new", "fitx_bring_own", { rows: [{ path: "users/new/profile/data", data: { weight: "70" } }] })).toBe(true);
});
