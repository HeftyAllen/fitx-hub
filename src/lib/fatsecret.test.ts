import { describe, expect, it, vi } from "vitest";
import { measuresOf, scaleServing, type FsServing } from "./fatsecret";

vi.mock("@/lib/firebase", () => ({ auth: {} }));
const serving = (serving_id: string, serving_description: string, grams: number | null, calories: number): FsServing => ({ serving_id, serving_description, ...(grams ? { metric_serving_amount: String(grams), metric_serving_unit: "g" } : {}), calories, protein: calories / 10, carbohydrate: 0, fat: 1 });
const beef = [serving("1", "1 oz boneless, cooked", 28.35, 71), serving("2", "100 g", 100, 252), serving("3", "1 serving (85 g)", 85, 214)];
describe("measuring a food", () => {
  it("starts in grams for people who use kilograms, and puts ounces last", () => { const list = measuresOf(beef, "metric"); expect(list.map(item => item.serving.serving_description)).toEqual(["grams", "1 serving (85 g)", "1 oz boneless, cooked"]); expect(list[0]).toMatchObject({ start: 100, step: 10 }); expect(scaleServing(list[0].serving, 150)).toMatchObject({ calories: 378, protein: 37.8 }); });
  it("leaves the list alone for people who use pounds", () => { expect(measuresOf(beef, "imperial").map(item => item.serving.serving_id)).toEqual(["1", "2", "3"]); });
  it("copes with foods that have no weight", () => { expect(measuresOf([serving("9", "1 slice", null, 80)], "metric").map(item => item.serving.serving_description)).toEqual(["1 slice"]); expect(measuresOf([], "metric")).toEqual([]); });
});
