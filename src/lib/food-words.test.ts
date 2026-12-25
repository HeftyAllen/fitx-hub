import { describe, expect, it } from "vitest";
import { isWholeDish, kcalOf, suggestDishes, suggestFoods } from "./food-words";
import { findMatches, index, near } from "./match";
import { findProducts } from "./sa-products";

describe("suggestions while typing", () => {
  it("finishes foods and dishes, and forgives a slip", () => {
    expect(suggestFoods("ban")[0]).toBe("Banana"); expect(suggestFoods("chikcen br")).toContain("Chicken breast"); expect(suggestFoods("boere")).toEqual(["Boerewors", "Boerewors roll"]); expect(suggestDishes("but ch")).toEqual(["Butter chicken"]); expect(suggestFoods("xyzzy")).toEqual([]);
  });
  it("only spends a recipe search on a whole dish", () => {
    expect(["chicken curry", "Pasta", "eggs", "tacos"].map(isWholeDish)).toEqual([true, true, true, true]); expect(["chick", "chicken cur", "", "blarg", "pasta b"].map(isWholeDish)).toEqual([false, false, false, false, false]);
  });
  it("finds shop products, brands and misspellings", () => {
    expect(findProducts("clo mil")[0].brand).toBe("Clover"); expect(findProducts("mlik").some(item => /milk/i.test(item.name))).toBe(true); expect(findProducts("tometoes")[0].name).toMatch(/tomato/i); expect(findProducts("")).toEqual([]);
  });
  it("puts what someone has often before the rest, and keeps short words exact", () => {
    const list = index([{ n: "Brown bread", t: 1 }, { n: "Brown rice", t: 8 }], item => item.n, item => -item.t / 10); expect(findMatches("brown", list)[0].n).toBe("Brown rice"); expect([near("egh", "egg"), near("brocoli", "broccoli"), near("braed", "bread")]).toEqual([false, true, true]);
  });
  it("reads the calories out of a food's description", () => { expect([kcalOf("Per 1 serving - Calories: 320kcal | Fat: 12.00g"), kcalOf("Per 100g - Calories: 1,020kcal"), kcalOf(), kcalOf("no numbers")]).toEqual([320, 1020, undefined, undefined]); });
});
