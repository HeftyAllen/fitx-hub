import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: string[] = [];
let filesFail = false;
vi.mock("firebase/storage", () => ({
  getStorage: () => ({}), ref: (_: unknown, path: string) => ({ path }),
  listAll: async (folder: { path: string }) => ({ items: [{ path: `${folder.path}/a.jpg` }], prefixes: folder.path.endsWith("ann") ? [{ path: `${folder.path}/progress` }] : [] }),
  deleteObject: async (item: { path: string }) => { if (filesFail) throw new Error("no"); calls.push(item.path); },
}));
vi.mock("@/lib/firebase", () => ({ auth: { app: {} }, db: {}, storage: {} }));
vi.mock("firebase/firestore", async original => ({
  ...await original<object>(), getFirestore: () => ({}), collection: (_: unknown, ...parts: string[]) => parts.join("/"), doc: (_: unknown, ...parts: string[]) => parts.join("/"),
  getDocs: async (path: string) => ({ docs: [{ ref: `${path}/1` }] }), deleteDoc: async (path: string) => { calls.push(path); }, setDoc: async (path: string, data: object) => { calls.push(`${path}=${Object.keys(data)}`); }, serverTimestamp: () => 0,
}));
import { eraseMember } from "./erase-member";
import { activityLabel, errorReporter } from "./activity";
import { dayOf, everyDay } from "./report-days";
import { hasConsented, LEGAL_VERSION, privacyPolicy, termsOfUse } from "./legal";
import { activeThisWeek, joinedThisWeek } from "./member-counts";

describe("deleting an account", () => {
  beforeEach(() => { calls.length = 0; filesFail = false; });
  it("removes photos, then every record, and leaves nothing personal in the marker", async () => {
    await eraseMember("ann");
    expect(calls.slice(0, 2).sort()).toEqual(["users/ann/a.jpg", "users/ann/progress/a.jpg"]);
    expect(calls).toContain("users/ann/weightLogs/1"); expect(calls.at(-2)).toBe("users/ann/profile/1"); expect(calls.at(-1)).toBe("users/ann=uid,deleted,deletedAt");
  });
  it("stops before touching any record when the photos can't be removed", async () => { filesFail = true; await expect(eraseMember("ann")).rejects.toThrow(); expect(calls).toEqual([]); });
});
describe("activity trail", () => {
  it("records each fault once, without personal details, noise or floods", () => {
    const sent: { message: string; page: string }[] = [], report = errorReporter(meta => sent.push(meta));
    report(new Error("foods is not iterable"), "/nutrition"); report(new Error("foods is not iterable"), "/nutrition");
    report(new TypeError("Failed to fetch"), "/"); report("ResizeObserver loop limit exceeded", "/"); report(undefined, "/"); report("bad value ann@x.test 0821234567", "/settings");
    expect(sent).toEqual([{ message: "foods is not iterable", page: "/nutrition" }, { message: "bad value [email] [number]", page: "/settings" }]);
    for (let i = 0; i < 50; i++) report(`fault ${i}`, "/"); expect(sent).toHaveLength(10);
  });
  it("shows words, not codes", () => { expect(activityLabel("workout.complete")).toBe("Finished a workout"); expect(activityLabel("old.thing_done")).toBe("old thing done"); });
});
describe("reports", () => {
  it("shows every date, with zeros for the quiet ones", () => {
    const at = (day: number, hour = 1) => new Date(2026, 11, day, hour);
    expect(everyDay([at(3), at(3, 23), at(6), at(20)], at(2, 18), at(6, 0))).toEqual([["02", 0], ["03", 2], ["04", 0], ["05", 0], ["06", 1]].map(([day, count]) => ({ day: `2026-12-${day}`, count })));
    expect(everyDay([], new Date(2026, 1, 27), new Date(2026, 2, 2)).map(item => item.day)).toEqual(["2026-02-27", "2026-02-28", "2026-03-01", "2026-03-02"]); expect(dayOf(at(1, 0))).toBe("2026-12-01");
  });
  it("counts this week's members", () => {
    const ago = (days: number) => ({ toDate: () => new Date(Date.now() - days * 864e5) });
    expect([joinedThisWeek({ createdAt: ago(6) }), joinedThisWeek({ createdAt: ago(8) }), joinedThisWeek({}), activeThisWeek({ lastLoginAt: ago(0) })]).toEqual([true, false, false, true]);
  });
});
it("asks again when the policy changes, and names who runs the app", () => {
  expect([hasConsented(null), hasConsented({}), hasConsented({ consent: { version: "2020-01-01" } }), hasConsented({ consent: { version: LEGAL_VERSION } })]).toEqual([false, false, false, true]);
  for (const make of [privacyPolicy, termsOfUse]) { const text = JSON.stringify(make("Example Pty Ltd", "Kilojoy", "You can reach us at a@b.test.")); expect(text).toContain("Example Pty Ltd"); expect(text).toContain("a@b.test"); }
});
