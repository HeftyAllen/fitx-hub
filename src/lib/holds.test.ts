import { describe, expect, it } from "vitest";
import { countBy, holdAt, SWITCH, timingFor, withTiming } from "./holds";
import { amount, planMinutes, planToSession } from "./workout";

const kind = (name: string, equipment = "body weight") => { const found = timingFor({ name, equipment }); return found && `${found.seconds}${found.sides ? " each" : ""}`; };
describe("exercises on a timer", () => {
  it("knows holds, stretches and steady cardio, and which have two sides", () => {
    for (const name of ["hamstring stretch", "neck side stretch", "bodyweight incline side plank", "side bridge v. 2", "Kneeling lat stretch", "runners stretch"]) expect(kind(name)).toBe("30 each");
    for (const name of ["Plank", "weighted front plank", "spine stretch", "butterfly yoga pose", "upward facing dog", "l-sit on floor", "handstand", "Wall sit", "front lever"]) expect(kind(name)).toBe("30");
    for (const name of ["run", "jump rope", "walking on incline treadmill", "high knee against wall"]) expect(kind(name)).toBe("60"); expect(kind("anything", "stationary bike")).toBe("60");
  });
  it("leaves counted exercises alone, even when the name sounds like a hold", () => {
    for (const name of ["front plank with twist", "push-up to side plank", "handstand push-up", "lever chest press", "side plank hip adduction", "weighted stretch lunge", "smith sprint lunge", "3/4 sit-up", "hanging leg raise", "front lever reps", "barbell bench press", "kettlebell hang clean", "farmers walk", "air bike", "single leg bridge with outstretched leg", "cable pushdown (with rope attachment)"]) expect(kind(name)).toBeNull();
  });
  it("fixes plans saved before, and respects a choice", () => {
    expect(withTiming({ name: "side bridge v. 2", reps: 10 })).toEqual({ name: "side bridge v. 2", reps: 30, timed: true, sides: true });
    expect(withTiming({ name: "plank", reps: 45 })).toEqual({ name: "plank", reps: 45, timed: true });
    expect(withTiming({ name: "Side plank", reps: 20, timed: true })).toMatchObject({ reps: 20, sides: true });
    for (const kept of [{ name: "plank", reps: 10, timed: false }, { name: "side plank", reps: 20, timed: true, sides: false }, { name: "squat", reps: 10 }]) expect(withTiming(kept)).toBe(kept);
    expect(planToSession([{ name: "hamstring stretch", sets: 2, reps: 10 }])[0]).toMatchObject({ timed: true, sides: true, plannedReps: 30 });
    expect(countBy({ name: "squat" }, true)).toEqual({ timed: true, reps: 30, sides: false }); expect(countBy({ name: "plank" }, false)).toEqual({ timed: false, reps: 10, sides: false });
  });
  it("goes left, switch, right, and keeps the seconds of a set that stops early", () => {
    const hold = { startsAt: 10_000, total: 30, sides: true }, at = (second: number) => holdAt(hold, 10_000 + second * 1000);
    expect(at(-2.5)).toMatchObject({ phase: "ready", left: 3, held: 0 }); expect(at(0)).toMatchObject({ phase: "hold", right: false, left: 30 }); expect(at(20)).toMatchObject({ left: 10, held: 10 });
    expect(at(30)).toMatchObject({ phase: "switch", right: true, left: SWITCH, held: 15 }); expect(at(30 + SWITCH)).toMatchObject({ phase: "hold", right: true, left: 30 }); expect(at(30 + SWITCH + 20)).toMatchObject({ left: 10, held: 25 });
    expect(at(60 + SWITCH)).toEqual({ phase: "done", right: true, left: 0, held: 30 }); expect(holdAt({ startsAt: 0, total: 20 }, 20_000)).toMatchObject({ phase: "done", held: 20 });
  });
  it("says it and plans for it", () => {
    expect(amount(30, true, true)).toBe("30 sec each side"); expect(planMinutes([{ sets: 2, reps: 60, restSeconds: 0, timed: true, sides: true }])).toBeGreaterThan(planMinutes([{ sets: 2, reps: 60, restSeconds: 0, timed: true, sides: false }]));
  });
});
