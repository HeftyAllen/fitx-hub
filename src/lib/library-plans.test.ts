import { expect, it, vi } from "vitest";
vi.mock("@/lib/firebase", () => ({ auth: {}, db: {}, storage: {} }));
import { dayText, exerciseItem, libraryWorkouts } from "./library-plans";

it("turns each day of a coach's plan into a workout a member can start", () => {
  const plan = { id: "p1", title: "Two day split", status: "published" as const, plan: [{ title: "Push", items: [exerciseItem("Barbell bench press", "chest", "pectorals", "barbell"), exerciseItem("Front plank", "waist", "abs", "body weight")] }, { title: "", items: [{ name: "Rest and walk" }] }, { title: "", items: [exerciseItem("Dumbbell goblet squat", "upper legs", "quads", "dumbbell")] }] };
  const made = libraryWorkouts(plan); expect(made.map(day => [day.id, day.name, day.exercises.length])).toEqual([["p1_1", "Two day split: Push", 2], ["p1_3", "Two day split: Day 3", 1]]);
  expect(made[0].exercises[0]).toMatchObject({ name: "Barbell bench press", bodyPart: "chest", sets: 3, reps: 10, restSeconds: 60 }); expect(made[0].exercises[1].timed).toBe(true);
  expect(dayText(plan.plan[0], 0)).toMatch(/^Day 1, Push: Barbell bench press 3 x 10, Front plank 3 x \d+ sec$/); expect(libraryWorkouts({ id: "old", title: "Old", status: "published", days: ["Day 1: Bench press"] })).toEqual([]);
  expect(libraryWorkouts({ ...plan, plan: [plan.plan[0]] })[0].name).toBe("Two day split");
});
