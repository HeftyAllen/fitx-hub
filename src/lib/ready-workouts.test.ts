import { describe, expect, it } from "vitest";
import { AREAS, gearNeeded, LEVELS, READY, readyWorkout } from "./ready-workouts";
import { planMinutes } from "./workout";

describe("ready-made workouts", () => {
  it("has three levels for every area, each longer than the one before", () => {
    expect(READY).toHaveLength(AREAS.length * LEVELS.length); expect(new Set(READY.map(item => item.id)).size).toBe(READY.length); expect(new Set(READY.map(item => item.name)).size).toBe(READY.length);
    for (const { id } of AREAS) { const [easy, medium, hard] = LEVELS.map(([level]) => readyWorkout(`ready-${id}-${level}`)!); expect(medium.exercises.length).toBeGreaterThan(easy.exercises.length); expect(hard.exercises.length).toBeGreaterThan(medium.exercises.length); expect(planMinutes(hard.exercises)).toBeGreaterThan(planMinutes(easy.exercises)); expect(planMinutes(hard.exercises)).toBeLessThan(100); }
  });
  it("can be done as written: real steps, sensible numbers, no exercise twice", () => {
    for (const workout of READY) { expect(new Set(workout.exercises.map(item => item.name)).size).toBe(workout.exercises.length);
      for (const item of workout.exercises) { expect(item.instructions!.length).toBe(3); expect(item.sets).toBeGreaterThan(0); expect(item.sets).toBeLessThanOrEqual(5); expect(item.restSeconds).toBeLessThanOrEqual(180); if (item.timed) expect(item.reps % 5).toBe(0); else expect(item.reps).toBeLessThanOrEqual(20); } }
  });
  it("says what you need, and nothing for the ones that need nothing", () => {
    for (const [level] of LEVELS) expect(gearNeeded(readyWorkout(`ready-home-${level}`)!.exercises)).toEqual([]);
    expect(gearNeeded(readyWorkout("ready-cardio-hard")!.exercises)).toEqual(["battle ropes", "medicine ball", "skipping rope", "tyre", "kettlebells", "bike"]);
  });
});
