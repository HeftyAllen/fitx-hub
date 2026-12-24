import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { createDatabase, type TestDatabase } from "./harness";

let db: TestDatabase;
beforeAll(async () => { db = await createDatabase("fitx_money_test"); });
afterAll(() => db.close());
const add = (path: string, data: object) => db.pool.query("insert into fitx.docs (path, parent, id, data) values ($1, regexp_replace($1, '/[^/]+$', ''), regexp_replace($1, '^.*/', ''), $2) on conflict (path) do update set data = excluded.data", [path, JSON.stringify(data)]);
const ask = (who: string | null, name: string, args: Record<string, unknown> = {}) => db.call(who, `fitx_money_${name}`, args) as Promise<any>;
const day = (back = 0) => new Date(Date.now() - back * 864e5).toISOString().slice(0, 10);
const enter = async (args: Record<string, unknown> = {}) => { const p_id = randomUUID(); await ask("boss", "add", { p_id, p_kind: "payment", p_cents: 9900, p_day: day(), ...args }); return p_id; };
const plan = { p_uid: "ann", p_plan: "plus", p_months: 1 };
const event = (ref: string, status: string, more: object = {}) => db.pool.query("select public.fitx_money_event($1::text, $2, 'payment', $3, $4, $5, $6, $7) as ok", Object.values({ p: "paystack", ref, status, cents: 9900, uid: "ann", plan: "plus", months: 1, ...more })).then(r => r.rows[0].ok);
const access = async () => (await db.pool.query("select data from fitx.docs where path = 'memberAccess/ann'")).rows[0]?.data;
const no = { code: "permission-denied" }, bad = { code: "invalid-argument" }, gone = { code: "not-found" };

beforeEach(async () => {
  await db.clear(); await db.pool.query("truncate fitx.money, fitx.erased");
  await add("users/ann", { name: "Ann" }); await add("users/ben", { name: "Ben" });
  for (const role of ["admin", "moderator", "staff", "coach", "readonly"]) await add(`admins/${role === "admin" ? "boss" : role}`, { role });
});

it("is only for administrators", async () => {
  for (const who of [null, "ann", "moderator", "staff", "coach", "readonly"]) {
    await expect(ask(who, "summary")).rejects.toMatchObject(no); await expect(ask(who, "list")).rejects.toMatchObject(no); await expect(ask(who, "cancel", { p_id: randomUUID() })).rejects.toMatchObject(no);
    await expect(ask(who, "add", { p_id: randomUUID(), p_kind: "payment", p_cents: 100, p_day: day() })).rejects.toMatchObject(no);
  }
  for (const who of ["ann", "boss"]) await expect(ask(who, "event", { p_provider: "paystack", p_ref: "x", p_kind: "payment", p_status: "paid", p_cents: 1 })).rejects.toMatchObject({ code: "internal", message: expect.stringContaining("permission denied") });
  const client = await db.pool.connect(); await client.query("set role anon"); await expect(client.query("select * from fitx.money")).rejects.toThrow(/permission denied/); await client.query("reset role"); client.release();
});
it("records each entry once and adds up the month", async () => {
  const p_id = randomUUID(); for (let i = 0; i < 2; i++) await ask("boss", "add", { p_id, p_kind: "payment", p_cents: 9900, p_day: day(), ...plan });
  await enter({ p_cents: 5000 }); await enter({ p_kind: "refund", p_cents: 2000, p_uid: "ann" }); await enter({ p_kind: "cost", p_cents: 3050, p_note: " Hosting " });
  const list = await ask("boss", "list"); expect(list).toHaveLength(4); expect(list[0]).toMatchObject({ kind: "cost", note: "Hosting", cents: 3050 }); expect(list[3]).toMatchObject({ name: "Ann", plan: "plus", months: 1, provider: "manual" });
  const { months, paying } = await ask("boss", "summary"); expect(months).toHaveLength(12); expect(months[11]).toEqual({ month: day().slice(0, 7), in: 14900, back: 2000, out: 3050 }); expect(months[0].in).toBe(0);
  expect(paying).toEqual([{ uid: "ann", plan: "plus", monthly: 9900, until: expect.any(String) }]);
  expect(await ask("boss", "list", { p_kind: "cost" })).toHaveLength(1); expect(await ask("boss", "list", { p_limit: 2, p_skip: 3 })).toHaveLength(1); expect(await ask("boss", "list", { p_to: day(3) })).toEqual([]);
});
it("spreads a yearly payment over its months and stops counting it once it runs out", async () => {
  await enter({ ...plan, p_months: 12, p_cents: 99000, p_day: day(40) }); await enter({ p_uid: "ben", p_plan: "pro", p_months: 1, p_cents: 19900, p_day: day(40) });
  expect((await ask("boss", "summary")).paying).toMatchObject([{ uid: "ann", monthly: 8250 }]);
});
it("keeps a cancelled entry on record but out of the totals", async () => {
  const id = await enter(plan); await ask("boss", "cancel", { p_id: id }); await ask("boss", "cancel", { p_id: id });
  expect(await ask("boss", "list")).toMatchObject([{ status: "cancelled" }]); const total = await ask("boss", "summary"); expect(total.months[11].in).toBe(0); expect(total.paying).toEqual([]);
  await expect(ask("boss", "cancel", { p_id: randomUUID() })).rejects.toMatchObject(gone);
});
it("refuses entries that make no sense", async () => {
  for (const args of [{ p_cents: 0 }, { p_cents: -5 }, { p_cents: null }, { p_kind: "gift" }, { p_day: day(-5) }, { p_day: null }, { p_plan: "plus" }, { p_plan: "plus", p_months: 1 }, { ...plan, p_months: 0 }, { ...plan, p_kind: "refund" }, { ...plan, p_plan: "gold" }, { p_method: "barter" }, { p_note: "x".repeat(201) }]) await expect(enter(args)).rejects.toMatchObject(bad);
  await expect(enter({ ...plan, p_uid: "nobody" })).rejects.toMatchObject(gone); expect(await ask("boss", "list")).toEqual([]);
});
it("handles a payment company's message once, however often it arrives", async () => {
  expect(await event("t1", "pending")).toBe(true); expect(await access()).toBeUndefined(); expect((await ask("boss", "summary")).waiting).toBe(1);
  expect(await event("t1", "paid")).toBe(true); const first = await access(); expect(first).toMatchObject({ plan: "plus", features: [], updatedBy: "payments" });
  expect(await event("t1", "paid")).toBe(false); expect(await event("t1", "failed")).toBe(false); expect(await access()).toEqual(first);
  await event("t2", "paid"); const days = ((await access()).expiresAt.$ts - first.expiresAt.$ts) / 864e8; expect(days).toBeGreaterThan(27); expect(days).toBeLessThan(32);
  const [row] = await ask("boss", "list"); await expect(ask("boss", "cancel", { p_id: row.id })).rejects.toMatchObject(gone);
  await expect(event("t3", "lost")).rejects.toThrow(/incomplete/); await event("t4", "paid", { uid: "stranger" }); expect((await ask("boss", "list"))[0]).toMatchObject({ uid: null, plan: null });
});
it("changing plan starts the new one today and keeps the trial and extras", async () => {
  await add("memberAccess/ann", { plan: "plus", features: ["library"], expiresAt: { $ts: (Date.now() + 300 * 864e5) * 1000 }, trialStartedAt: { $ts: 5 }, updatedAt: { $ts: 1 }, updatedBy: "boss" });
  await event("t1", "paid", { plan: "pro" }); const now = await access(); expect(now).toMatchObject({ plan: "pro", features: ["library"], trialStartedAt: { $ts: 5 } }); expect((now.expiresAt.$ts / 1000 - Date.now()) / 864e5).toBeLessThan(32);
});
it("keeps the amounts but not the person when an account is deleted", async () => {
  await enter({ ...plan, p_note: "Ann paid cash" }); await db.call("ann", "fitx_erase_member", { p_uid: "ann" });
  expect(await ask("boss", "list")).toMatchObject([{ uid: null, name: "Former member", note: "", cents: 9900 }]); expect((await ask("boss", "summary")).months[11].in).toBe(9900);
});
