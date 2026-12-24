import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/firebase", () => ({ auth: {}, db: {} })); vi.mock("@/lib/data/firestore", () => ({}));
import { faults, kindOf, peoplePerDay, sentence, visits, type TrailEvent } from "./activity-trail";
const names = (uid: string) => ({ a: "Ann", b: "Ben" } as Record<string, string>)[uid], noon = new Date(2027, 0, 10, 12).getTime();
const at = (id: string, userId: string, action: string, minutes: number, meta: object = {}): TrailEvent => ({ id, userId, action, meta, at: noon - minutes * 6e4 });
describe("activity trail", () => {
  it("writes plain sentences", () => {
    expect(sentence({ action: "admin.role.change", meta: { uid: "a", role: "staff" } }, names)).toBe("made Ann a support staff member"); expect(sentence({ action: "admin.invite.send", meta: { uid: "b", role: "readonly" } }, names)).toBe("invited Ben to join as an analyst");
    expect(sentence({ action: "admin.role.change", meta: { uid: "a", role: null } }, names)).toBe("took Ann off the team"); expect(sentence({ action: "admin.user.suspend", meta: { uid: "gone", suspended: false } }, names)).toBe("let a member who has left back in"); expect(sentence({ action: "workout.complete" }, names)).toBe("finished a workout"); expect(sentence({ action: "x.y" }, names)).toBe("x y");
  });
  it("joins one person's visit and counts repeats, but not across a long gap", () => {
    const list = visits([at("1", "a", "meal.log", 0), at("2", "b", "auth.login", 1), at("3", "a", "meal.log", 5), at("4", "a", "auth.login", 20), at("5", "a", "auth.login", 200)], names);
    expect(list.map(item => [item.userId, item.lines.map(line => [line.text, line.count])])).toEqual([["a", [["logged food", 2], ["signed in", 1]]], ["b", [["signed in", 1]]], ["a", [["signed in", 1]]]]);
  });
  it("gathers the same fault and counts people per day", () => {
    const events = [at("1", "a", "app.error", 0, { message: "X", page: "/p" }), at("2", "b", "app.error", 9, { message: "X", page: "/p" }), at("3", "a", "app.error", 10, { message: "Y" }), at("4", "a", "meal.log", 1500)];
    expect(faults(events)).toMatchObject([{ message: "X", count: 2, people: ["a", "b"] }, { message: "Y", count: 1 }]); expect(peoplePerDay(events, 3, new Date(noon)).map(item => item.people)).toEqual([0, 1, 2]);
  });
  it("sorts team work from member activity", () => { expect(["library.plan.publish", "library.plan.optIn", "admin.role.change", "payment.start", "app.error"].map(kindOf)).toEqual(["team", "training", "team", "community", "fault"]); });
});
