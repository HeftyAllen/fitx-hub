import { expect, it, vi } from "vitest";
vi.mock("@/lib/firebase", () => ({ auth: {}, db: {}, storage: {} }));
import { toPlanExercise, trainingDates } from "./training";
it("books the chosen weekdays from today, in local time, even just after midnight", () => {
  const thursday = new Date(2026, 11, 24, 0, 20);
  expect(trainingDates(["Thu"], 2, thursday)).toEqual(["2026-12-24", "2026-12-31"]);
  expect(trainingDates(["Mon", "Sun"], 1, thursday)).toEqual(["2026-12-27", "2026-12-28"]);
});
it("saves the steps with the plan and never an empty field the database would refuse", () => {
  const saved = toPlanExercise({ id: "1", name: "squat", bodyPart: "upper legs", equipment: "barbell", target: "quads", instructions: Array(20).fill("x") });
  expect(saved.instructions).toHaveLength(12); expect(saved).not.toHaveProperty("gifUrl"); expect(Object.values(saved)).not.toContain(undefined);
});
