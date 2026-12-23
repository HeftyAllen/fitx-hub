import { describe, expect, it } from "vitest";
import { changeCell, mealsForDay, weekKey, type WeekCells } from "./meal-plan";

const wednesday = new Date(2026, 11, 23);
const generated = [{ date: "2026-12-23", meals: [{ id: 1, title: "Burrito" }, { id: 2, title: "Burger" }, { id: 3, title: "Tortellini" }] }];
const titles = (cells?: WeekCells) => mealsForDay(wednesday, cells, generated).map(item => `${item.meal}: ${item.cell.title}`);

describe("one weekly meal plan", () => {
  it("shows generated meals in their slots when nothing was typed", () => {
    expect(titles()).toEqual(["Breakfast: Burrito", "Lunch: Burger", "Dinner: Tortellini"]);
    expect(mealsForDay(new Date(2026, 11, 24), undefined, generated)).toEqual([]);
  });
  it("lets typed meals win and keeps the rest", () => {
    expect(titles({ "Wed-Lunch": { title: "Pap & chicken", calories: 600 }, "Wed-Snack": { title: "Apple" }, "Tue-Lunch": { title: "Other day" } }))
      .toEqual(["Breakfast: Burrito", "Lunch: Pap & chicken", "Dinner: Tortellini", "Snack: Apple"]);
  });
  it("keeps a removed meal removed", () => {
    expect(titles(changeCell({}, "Wed-Lunch", null, true))).toEqual(["Breakfast: Burrito", "Dinner: Tortellini"]);
    expect(changeCell({ "Wed-Snack": { title: "Apple" } }, "Wed-Snack", null, false)).toEqual({});
  });
  it("puts every day from Monday to Sunday in the same week", () => {
    expect(new Set([21, 23, 27].map(day => weekKey(new Date(2026, 11, day)))).size).toBe(1);
    expect(weekKey(new Date(2026, 11, 28))).not.toBe(weekKey(wednesday));
  });
});
