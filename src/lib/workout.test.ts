import { describe, expect, it } from "vitest";
import { bestSet, clock, daysAgo, planMinutes, lastTimeFor, lastTimes, planToSession, platesFor, startFromLast, usesWeight, volumeOf } from "./workout";

const plan = planToSession([{ name: "Barbell bench press", equipment: "barbell", sets: 3, reps: 8 }, { name: "Plank", equipment: "body weight", sets: 1, reps: 1, restSeconds: 0 }]);
const log = (day: string, sets: { weight: number; reps: number; completed?: boolean }[]) => ({ date: new Date(day), exercises: [{ name: "Barbell  Bench Press", sets }] });

describe("live workout", () => {
  it("asks for a weight only where there is one, unless the member says otherwise", () => {
    expect(plan.map(usesWeight)).toEqual([true, false]);
    expect(usesWeight({ equipment: "body weight", trackWeight: true })).toBe(true);
  });
  it("starts from the newest workout, whatever order they come in, and never over a set already done", () => {
    const found = lastTimes([log("2026-12-01", [{ weight: 50, reps: 8 }]), log("2026-12-20", [{ weight: 60, reps: 8 }, { weight: 62.5, reps: 6 }, { weight: 99, reps: 1, completed: false }]), log("2026-12-10", [{ weight: 55, reps: 8 }])]);
    expect(lastTimeFor(found, "barbell bench press")?.sets).toEqual([{ weight: 60, reps: 8 }, { weight: 62.5, reps: 6 }]);
    expect(startFromLast(plan, found)[0].sets.map(set => set.weight)).toEqual([60, 62.5, 62.5]);
    expect(startFromLast(plan, found)[1]).toBe(plan[1]);
    const begun = [{ ...plan[0], sets: plan[0].sets.map((set, i) => i ? set : { ...set, weight: 40, completed: true }) }];
    expect(startFromLast(begun, found)).toEqual(begun);
  });
  it("loads a 20 kg bar the way a lifter would", () => {
    expect(platesFor(20)).toEqual({ plates: [], short: 0 });
    expect(platesFor(60)).toEqual({ plates: [20], short: 0 });
    expect(platesFor(102.5)).toEqual({ plates: [25, 15, 1.25], short: 0 });
    expect(platesFor(61)).toEqual({ plates: [20], short: 1 });
    expect(platesFor(15)).toBeNull();
  });
  it("adds up only finished sets", () => {
    expect(volumeOf([{ ...plan[0], sets: [{ weight: 60, reps: 8, completed: true }, { weight: 60, reps: 8, completed: false }] }])).toBe(480);
    expect(bestSet([{ weight: 60, reps: 8 }, { weight: 60, reps: 10 }, { weight: 50, reps: 12 }])).toEqual({ weight: 60, reps: 10 });
  });
  it("counts lifting and the rests between sets, not after the last", () => { expect(planMinutes([{ sets: 4, restSeconds: 60 }])).toBe(8); expect(planMinutes(undefined)).toBe(0); });
  it("reads times simply", () => {
    expect([clock(4), clock(605), clock(3845)]).toEqual(["0:04", "10:05", "1:04:05"]);
    const now = new Date(2026, 11, 24, 1).getTime();
    expect([daysAgo(new Date(2026, 11, 24, 0).getTime(), now), daysAgo(new Date(2026, 11, 23, 23).getTime(), now), daysAgo(new Date(2026, 11, 20, 9).getTime(), now)]).toEqual(["earlier today", "yesterday", "4 days ago"]);
  });
});
