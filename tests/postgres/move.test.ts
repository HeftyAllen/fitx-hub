import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Firestore } from "firebase/firestore";
import * as F from "@/lib/data/api";
import { createDatabase, type TestDatabase } from "./harness";

// The old database is played by a second PostgreSQL one behind the Firestore-compatible layer.
const later = (name: keyof typeof F) => (...args: unknown[]) => (F[name] as (...args: unknown[]) => unknown)(...args);
vi.mock("firebase/firestore", async original => ({ ...await original<typeof import("firebase/firestore")>(), collection: (...args: unknown[]) => later("collection")(...args), doc: (...args: unknown[]) => later("doc")(...args), documentId: (...args: unknown[]) => later("documentId")(...args), limit: (...args: unknown[]) => later("limit")(...args), orderBy: (...args: unknown[]) => later("orderBy")(...args), query: (...args: unknown[]) => later("query")(...args), startAfter: (...args: unknown[]) => later("startAfter")(...args), getDocsFromServer: (...args: unknown[]) => later("getDocs")(...args), getDocFromServer: (...args: unknown[]) => later("getDoc")(...args) }));
const { moveEverything, bringOwnData, chunks } = await import("@/lib/data/move");
const { Timestamp } = await import("firebase/firestore");

let old: TestDatabase, fresh: TestDatabase;
beforeAll(async () => { old = await createDatabase("fitx_move_old"); fresh = await createDatabase("fitx_move_new"); });
afterAll(async () => { await old.close(); await fresh.close(); });
const fingerprint = async (db: TestDatabase, like = "%") => (await db.pool.query("select count(*)::int n, md5(string_agg(path || data::text, '|' order by path collate \"C\")) h from fitx.docs where path like $1", [like])).rows[0];
beforeEach(async () => {
  await old.clear(); await fresh.clear(); await fresh.pool.query("delete from fitx.config where key = 'import_uid'");
  const seed = old.trusted(), put = (path: string, data: Record<string, unknown>) => F.setDoc(new F.DocRef(seed, path), data);
  await put("admins/boss", { role: "admin" }); await put("users/boss", { name: "Boss" });
  for (const id of ["ann", "bob"]) { await put(`users/${id}`, { name: id, role: "legacy", createdAt: Timestamp.fromMillis(1_700_000_000_000) }); await put(`users/${id}/profile/data`, { goalType: "lose", role: "legacy", weight: 80.25 }); await put(`users/${id}/foodLogs/2026-12-01`, { foods: [{ name: "Pap “& vleis” 💪", kcal: 512.5 }], water: 3 }); }
  await put("supportTickets/t1", { userId: "ann" }); await put("supportTickets/t1/messages/m1", { body: "Help", authorId: "ann" }); await put("memberAccess/ghost", { plan: "pro" }); await put("communityMemberships/ghost/groups/g", { uid: "ghost" });
  await old.pool.query("insert into fitx.docs (path,parent,id,data) select 'users/ann/weightLogs/w'||i, 'users/ann/weightLogs', 'w'||i, jsonb_build_object('weight', 80 + i, 'date', fitx.ts(now())) from generate_series(1, 1203) i");
});

describe("moving from Firestore", () => {
  it("copies every record exactly, checks each one, and can be repeated", async () => {
    await fresh.pool.query("insert into fitx.config values ('import_uid', 'boss')");
    const source = await old.client("boss") as unknown as Firestore, rpc = (name: string, args: Record<string, unknown>) => fresh.call("boss", name, args);
    const report = await moveEverything(source, rpc, () => {});
    expect(report.different).toEqual([]); expect(report.unreadable).toEqual([]); expect(report.copied["users / weightLogs"]).toBe(1203); expect(report.total).toBe((await fingerprint(old)).n);
    expect(await fingerprint(fresh)).toEqual(await fingerprint(old));
    await fresh.pool.query("update fitx.docs set data = '{}' where path = 'users/ann/weightLogs/w7'"); await moveEverything(source, rpc, () => {}); expect(await fingerprint(fresh)).toEqual(await fingerprint(old));
  });
  it("refuses everyone but the named account, and reports what it could not read", async () => {
    await expect(fresh.call("boss", "fitx_import", { rows: "[]" })).rejects.toMatchObject({ code: "permission-denied" });
    await fresh.pool.query("insert into fitx.config values ('import_uid', 'ann')"); await expect(fresh.call("boss", "fitx_import", { rows: "[]" })).rejects.toMatchObject({ code: "permission-denied" }); await expect(fresh.call(null, "fitx_import", { rows: "[]" })).rejects.toMatchObject({ code: "permission-denied" });
    const report = await moveEverything(await old.client("ann") as unknown as Firestore, (name, args) => fresh.call("ann", name, args), () => {}); expect(report.unreadable.map(item => item.path)).toContain("users");
  });
  it("lets a missed member bring their own records once, and nobody else's", async () => {
    const open = async () => await old.client("ann") as unknown as Firestore, rpc = (name: string, args: Record<string, unknown>) => fresh.call("ann", name, args);
    await bringOwnData(open, "ann", rpc);
    expect((await fingerprint(fresh, "users/ann/weightLogs/%"))).toEqual(await fingerprint(old, "users/ann/weightLogs/%"));
    const profile = (await fresh.pool.query("select data from fitx.docs where path = 'users/ann/profile/data'")).rows[0].data; expect(profile).toEqual({ goalType: "lose", weight: 80.25 });
    expect(await fresh.call("ann", "fitx_bring_own", { rows: JSON.stringify([{ path: "users/ann/foodLogs/x", data: {} }]) })).toBe(false);
    for (const path of ["users/ann", "admins/bob", "users/bob/adminInvites/i", "users/bobby/x/y", "memberAccess/bob"]) await expect(fresh.call("bob", "fitx_bring_own", { rows: JSON.stringify([{ path, data: { role: "admin" } }]) })).rejects.toMatchObject({ code: "permission-denied" });
    await fresh.pool.query("insert into fitx.docs (path,parent,id,data) values ('users/bob','users','bob','{\"suspended\":true}')"); await fresh.call("bob", "fitx_bring_own", { rows: JSON.stringify([{ path: "users/bob", data: { suspended: false } }, { path: "users/bob/profile/data", data: { a: 1 } }]) });
    expect((await fresh.pool.query("select data from fitx.docs where path = 'users/bob'")).rows[0].data).toEqual({ suspended: true });
  });
  it("keeps parcels small enough to send", () => { const rows = Array.from({ length: 950 }, (_, i) => ({ path: `a/${i}`, data: { t: "x".repeat(i % 5 ? 10 : 9000) } })); const parts = chunks(rows); expect(parts.flat()).toEqual(rows); expect(Math.max(...parts.map(part => part.length))).toBeLessThanOrEqual(200); });
});
