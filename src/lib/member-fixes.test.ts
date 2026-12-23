import { describe, expect, it } from "vitest";
import { activityFor, savedGoal } from "./goals";
import { buildWeek, shoppingList, toDish, type Dish } from "./meal-builder";
import { findNewRecords } from "./new-records";
import { countOf, profileKg, readBodyWeight, readHeight, showHeight, showVolume } from "./units";

describe("units and limits", () => {
  it("refuses impossible weights and keeps the sign-up limits", () => {
    for (const bad of ["9999", "0", "19.9", "651", "abc", ""]) expect(readBodyWeight(bad)).toHaveProperty("error");
    expect(readBodyWeight("80,2")).toEqual({ kg: 80.2 });
    expect(readBodyWeight("176", "imperial")).toEqual({ kg: 79.83 });
    expect(readBodyWeight("9999", "imperial")).toHaveProperty("error");
  });
  it("converts the lifted total, not only its label", () => {
    expect(showVolume(600, "metric")).toBe("600 kg"); expect(showVolume(600, "imperial").replace(/\D/g, "")).toBe("1323"); expect(showVolume(25_000)).toBe("25.0k kg");
  });
  it("reads heights the way people write them", () => {
    expect(readHeight("5'10\"", "imperial")).toEqual({ cm: 177.8 }); expect(readHeight("5 ft 10", "imperial")).toEqual({ cm: 177.8 });
    expect(showHeight(177.8, "imperial")).toBe("5'10\""); expect(readHeight("178")).toEqual({ cm: 178 }); expect(readHeight("20")).toHaveProperty("error");
    expect(profileKg({ weight: "176", weightUnit: "lbs" })).toBeCloseTo(79.8, 1);
  });
  it("counts in proper English", () => { expect(countOf(1, "day")).toBe("1 day"); expect(countOf(2, "item")).toBe("2 items"); });
});
it("shows the goal from sign-up, or the one an older Settings page saved", () => {
  expect(savedGoal({ goalType: "muscle" })).toBe("Build Muscle"); expect(savedGoal({ goal: "Stay Active" })).toBe("General Fitness"); expect(savedGoal({})).toBe("");
  expect([1, 3, 5, 7].map(activityFor)).toEqual(["Lightly Active", "Moderately Active", "Very Active", "Elite Athlete"]);
});
describe("records from workouts", () => {
  const set = (weight: number, reps = 10, completed = true) => ({ weight, reps, completed });
  it("saves the heaviest finished set when it beats the last record", () => {
    const found = findNewRecords("w1", [{ name: "Bench Press", sets: [set(60), set(80, 5), set(120, 1, false)] }], [{ exerciseName: "bench press", category: "strength", value: 70, unit: "kg" }]);
    expect(found).toMatchObject([{ id: "w1-bench-press", exerciseName: "Bench Press", value: 80, unit: "kg" }]);
  });
  it("ignores lighter sets, bodyweight sets and records kept in pounds that are heavier", () => {
    expect(findNewRecords("w1", [{ name: "Squat", sets: [set(100)] }], [{ exerciseName: "Squat", category: "strength", value: 225, unit: "lbs" }])).toEqual([]);
    expect(findNewRecords("w1", [{ name: "Push up", sets: [set(0, 30)] }], [])).toEqual([]);
  });
});
describe("meal plans that follow the member's targets", () => {
  const dish = (id: number, calories: number, protein: number, fat: number): Dish => ({ id, title: `Dish ${id}`, servings: 2, calories, protein, fat, carbs: (calories - protein * 4 - fat * 9) / 4, ingredients: [{ name: "rice", amount: 50, unit: "g", aisle: "Pasta and Rice" }] });
  let seed = 7; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const breakfasts = Array.from({ length: 12 }, (_, i) => dish(i + 1, 350 + i * 20, 18 + i * 2, 10 + i)), mains = Array.from({ length: 40 }, (_, i) => dish(100 + i, 420 + i * 12, 30 + (i % 9) * 4, 9 + (i % 7) * 3));
  it("lands near calories, protein and fat for very different members", () => {
    for (const target of [{ calories: 1600, protein: 120, carbs: 160, fat: 53 }, { calories: 2400, protein: 180, carbs: 240, fat: 80 }, { calories: 3040, protein: 304, carbs: 266, fat: 84 }]) {
      const week = buildWeek(breakfasts, mains, target, random); expect(Object.keys(week)).toHaveLength(7);
      for (const day of Object.values(week)) {
        expect(Math.abs(day.nutrients.calories - target.calories) / target.calories).toBeLessThan(0.1);
        expect(day.nutrients.protein / target.protein).toBeGreaterThan(0.75); expect(day.nutrients.fat / target.fat).toBeLessThan(1.35);
      }
      const uses = Object.values(week).flatMap(day => day.meals.map(meal => meal.id));
      expect(Math.max(...uses.map(id => uses.filter(other => other === id).length))).toBeLessThanOrEqual(2);
    }
  });
  it("gives nothing rather than a broken plan when there are too few recipes", () => expect(buildWeek([], mains, { calories: 2000, protein: 1, carbs: 1, fat: 1 })).toEqual({}));
  it("adds the same ingredient up into one shopping line", () => {
    const recipe = toDish({ id: 1, title: "Chicken rice", servings: 2, nutrition: { nutrients: [{ name: "Calories", amount: 500 }] }, extendedIngredients: [{ name: "rice", aisle: "Pasta and Rice", measures: { metric: { amount: 200, unitShort: "g" } } }, { name: "salt" }] })!;
    expect(shoppingList([{ ...recipe, portions: 1 }, { ...recipe, portions: 2 }])).toEqual([{ name: "Rice", category: "pantry", qty: "300 g" }]);
  });
});
