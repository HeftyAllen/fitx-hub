import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/firebase", () => ({ auth: {} }));
vi.mock("@/lib/data/live", () => ({ databaseCall: () => async () => [] }));
import { howLong, inbox, keepIds, NO_STATE, noticeOf, welcomeNotice, type RawNotice } from "./notices";

const ctx = { units: "metric" as const, plan: "Pro" }, day = 864e5, now = Date.now(), at = (ago: number) => new Date(now - ago).toISOString(), by = { uid: "b", name: "Ben", photo: "" };
const make = (raw: Partial<RawNotice> & { id: string; what: string }, ago = 1000) => noticeOf({ at: at(ago), ...raw }, ctx)!;
describe("what is under the bell", () => {
  it("says what happened and leads there", () => {
    expect(make({ id: "c", what: "cheer", by, count: 1, post: "p1", kind: "run" })).toMatchObject({ title: "Ben cheered your run", to: "/community?post=p1" });
    expect([2, 4].map(count => make({ id: "c", what: "cheer", by, count, post: "p1" }).title)).toEqual(["Ben and 1 other cheered your post", "Ben and 3 others cheered your post"]);
    expect(make({ id: "r", what: "record", title: "Bench press", value: 80, unit: "kg" }).text).toBe("Bench press, 80 kg");
    expect(make({ id: "w", what: "week", count: 3, minutes: 95, metres: 5200 })).toMatchObject({ title: "Last week: 3 workouts", text: "95 minutes and 5.2 km on your feet" });
    expect(make({ id: "t", what: "trial_over" }).title).toBe("Your free days of Pro are over"); expect(make({ id: "k", what: "coach", kind: "class", title: "Legs", name: "Zara Smith" }).title).toBe("Zara sent you a class");
    expect(noticeOf({ id: "x", what: "from-the-future", at: at(0) }, ctx)).toBeNull();
  });
  it("only opens links that are safe", () => {
    expect(make({ id: "a", what: "announcement", title: "Hi", url: "/recipes" }).to).toBe("/recipes"); expect(make({ id: "a", what: "announcement", title: "Hi", url: "https://example.com/x" }).out).toBe("https://example.com/x");
    for (const url of ["javascript:alert(1)", "//evil.example", "http://example.com"]) { const item = make({ id: "a", what: "announcement", title: "Hi", url }); expect(item.to ?? item.out).toBeUndefined(); }
  });
  it("remembers what was read and cleared, and leaves out what nobody asked for", () => {
    const items = [make({ id: "one", what: "follow", by }, 5000), make({ id: "two", what: "plan", title: "Push" }, 9000), make({ id: "week_1", what: "week", count: 1 }, 2 * day), make({ id: "ann_old", what: "announcement", title: "Old" }, 9 * day), make({ id: "s", what: "support", text: "Hi" }, 4000)];
    const ids = (state = NO_STATE, choices = {}, joined = 0) => inbox(items, state, choices, joined).map(item => item.id);
    expect(ids()).toEqual(["s", "one", "two", "week_1", "ann_old"]); expect(ids({ ...NO_STATE, gone: ["one"], goneBefore: now - day })).toEqual(["s", "two"]);
    expect(ids(NO_STATE, { community: false, workoutReminders: false, weeklySummary: false })).toEqual(["s", "ann_old"]); expect(ids(NO_STATE, {}, now - 5 * day)).not.toContain("ann_old");
    expect(inbox(items, { ...NO_STATE, read: ["s"], readBefore: now - day }).filter(item => !item.read).map(item => item.id)).toEqual(["one", "two"]); expect(keepIds(["one", "one", "lost"], items)).toEqual(["one"]);
    expect(welcomeNotice(now, "Kilojoy").to).toContain("ready");
  });
  it("tells the time in a few letters", () => { const noon = new Date(2026, 11, 31, 12).getTime(); expect([10_000, 5 * 6e4, 3 * 36e5, day, 5 * day].map(ago => howLong(noon - ago, noon))).toEqual(["now", "5 min", "3 h", "Yesterday", expect.stringContaining("26")]); });
});
