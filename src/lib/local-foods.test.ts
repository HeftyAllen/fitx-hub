import { describe, expect, it, vi } from "vitest";
import { findLocalFoods, isLocal, localFood, LOCAL_FOODS } from "./local-foods";
import { measuresOf, scaleServing } from "./fatsecret";

vi.mock("@/lib/firebase", () => ({ auth: {} }));
const first = (typed: string) => findLocalFoods(typed)[0]?.food_name;
describe("the app's own foods", () => {
  it("has more than 400 foods, each with its own id", () => {
    expect(LOCAL_FOODS.length).toBeGreaterThan(400);
    expect(new Set(LOCAL_FOODS.map(food => food.id)).size).toBe(LOCAL_FOODS.length);
  });
  it("has numbers that add up: calories follow from protein, carbs and fat", () => {
    const odd = LOCAL_FOODS.filter(({ name, per100: [calories, protein, carbs, fat, fiber] }) => {
      if (/beer|wine|spirits/i.test(name)) return false;
      const most = protein * 4.3 + carbs * 4.2 + fat * 9.2, least = protein * 3.2 + Math.max(0, carbs - fiber) * 3.4 + fat * 8.2;
      return calories > most + 12 || calories < least - 12;
    });
    expect(odd.map(food => `${food.name} ${food.per100}`)).toEqual([]);
  });
  it("has no impossible amounts and only sensible portions", () => {
    for (const { name, per100, sizes } of LOCAL_FOODS) {
      expect(per100.length, name).toBe(5); expect(per100[1] + per100[2] + per100[3], name).toBeLessThanOrEqual(103.5); expect(per100[0], name).toBeLessThanOrEqual(902);
      expect(sizes.length, name).toBeGreaterThan(0); for (const [label, amount] of sizes) { expect(label, name).toBeTruthy(); expect(amount, name).toBeGreaterThan(1); expect(amount, name).toBeLessThanOrEqual(850); }
    }
  });
  it("finds a food by its plain, local or brand name", () => {
    expect(first("pap")).toMatch(/pap/i); expect(first("mieliepap")).toBe("Stiff pap"); expect(first("magwinya")).toBe("Vetkoek"); expect(first("weet-bix")).toBe("Wheat biscuits");
    expect(first("lucky star")).toBe("Pilchards in tomato sauce"); expect(first("mogodu")).toMatch(/mogodu/i); expect(first("umngqusho")).toMatch(/samp/i); expect(first("black label")).toBe("Beer");
    expect(first("egg")).toMatch(/egg/i); expect(first("banana")).toBe("Banana"); expect(first("chicken breast")).toBe("Chicken breast, grilled"); expect(first("rice")).toBe("White rice, cooked"); expect(first("milk")).toMatch(/(full cream|low fat) milk/i); expect(first("boerewors")).toBe("Boerewors, grilled"); expect(findLocalFoods("coke").map(food => food.food_name)).toEqual(["Cola", "Cola, sugar free"]); expect(first("bunny")).toMatch(/^Bunny chow/);
  });
  it("says what a normal portion holds", () => { expect(findLocalFoods("stiff pap")[0].food_description).toBe("Per 1 cup (250 g) - Calories: 298kcal | Fat: 1.5g | Carbs: 64g | Protein: 5.8g"); expect(findLocalFoods("cola")[0].food_description).toMatch(/^Per 1 can \(330 ml\) - Calories: 139kcal/); });
  it("forgives a spelling slip, and finds nothing for nonsense or one letter", () => {
    expect(first("boerwors")).toMatch(/boerewors/i); expect(findLocalFoods("qqqqxz")).toEqual([]); expect(findLocalFoods("a")).toEqual([]);
  });
  it("gives grams first and then household measures, with the right numbers", () => {
    const pap = localFood("za-stiff-pap")!, measures = measuresOf(pap.servings, "metric");
    expect(isLocal(pap.food_id)).toBe(true); expect(measures.map(item => item.serving.serving_description)).toEqual(["grams", "1 cup", "1 serving spoon"]);
    expect(scaleServing(measures[0].serving, 100).calories).toBe(119); expect(scaleServing(measures[1].serving, 1).calories).toBe(298);
    expect(pap.note).toContain("home recipe"); expect(localFood("za-banana")!.note).toBeUndefined(); expect(localFood("za-nope")).toBeNull();
    expect(measuresOf(localFood("za-cola")!.servings, "metric")[0].serving.serving_description).toBe("ml");
  });
});
