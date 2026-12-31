import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/firebase", () => ({ auth: {}, db: {} })); vi.mock("@/lib/data/firestore", () => ({ usingPostgres: true }));
import { allergensIn, asOurs, containsOf, dietClash, gramsOf, ingredientOf, knownFood, perServing, suggestIngredients, showCoachRecipe, type CoachRecipe } from "./coach-recipes";
import { findOurRecipes, OUR_RECIPES, readAvoided } from "./our-recipes";
import { shoppingList, toDish } from "./meal-builder";
import { cleanCode, inviteText, joinLink, keepInvitation, dropInvitation, showCode, waitingInvitation } from "./coach-codes";

const RECIPE: CoachRecipe = { id: "a1", by: "Thandi", mine: false, yours: true, everyone: false, published: true, data: { title: "Post-gym peanut chicken", note: "Eat within an hour", type: "main course", minutes: 25, servings: 2, ingredients: [ingredientOf("Chicken breast fillets", 300, "g"), ingredientOf("Peanut butter", 2, "tbsp"), ingredientOf("Egg", 2, ""), ingredientOf("Salt", 0, "g")], steps: ["Fry.", "Serve."], per: [450, 48, 12, 20, 3], diets: ["dairy free"], contains: ["egg", "peanuts"], photo: "" } };
describe("recipes from coaches", () => {
  it("spots allergens and isn't fooled by names that only sound like one", () => {
    expect(allergensIn(["2 eggs", "1 cup amasi", "4 slices brown bread"])).toEqual(["milk", "egg", "gluten", "soya"]); expect(allergensIn(["Peanut butter"])).toEqual(["peanuts"]); expect(allergensIn(["Boerewors"])).toEqual(["gluten", "soya"]); expect(allergensIn(["Hake", "Prawns", "Tahini"])).toEqual(["sesame", "fish", "shellfish"]);
    expect(allergensIn(["Coconut milk", "Butternut", "Butter beans", "Rice flour", "Nutmeg", "Eggplant", "Cream of tartar"])).toEqual([]); expect(allergensIn(["Almond milk"])).toEqual(["tree nuts"]); expect(allergensIn(["Soya milk"])).toEqual(["soya"]);
  });
  it("finds at least what our own recipes are known to contain, apart from hidden ones", () => {
    const missed = OUR_RECIPES.flatMap(recipe => { const seen = allergensIn(recipe.ingredients.map(item => `${item.t} ${item.n}`)); return recipe.contains.filter(name => !seen.includes(name)).map(name => `${recipe.title}: ${name}`); }); expect(missed).toEqual([]);
  });
  it("won't let a dish be called something it isn't", () => {
    expect(dietClash("vegan", ["milk"], ["amasi"])).toBe("milk"); expect(dietClash("vegetarian", [], ["Chicken breast"])).toBe("chicken"); expect(dietClash("pescetarian", ["fish"], ["Hake"])).toBe(""); expect(dietClash("vegan", [], ["Honey"])).toBe("honey"); expect(dietClash("gluten free", ["gluten"], [])).toBe("gluten"); expect(dietClash("vegan", ["soya"], ["Soya mince"])).toBe("");
  });
  it("weighs what a kitchen measures", () => {
    expect(gramsOf("Egg", 2, "")).toBe(104); expect(gramsOf("Onion, finely chopped", 1, "")).toBe(110); expect(gramsOf("Rolled oats", 1, "cup")).toBe(95); expect(gramsOf("Sunflower oil", 1, "tbsp")).toBeCloseTo(13.8); expect(gramsOf("Beef shin, bone in", 1000, "g")).toBe(750); expect(gramsOf("Magic dust", 3, "")).toBe(0);
    expect(ingredientOf("Onion", 2, "").t).toBe("2 onions"); expect(ingredientOf("Onion, sliced", 2, "").t).toBe("2 onions, sliced"); expect(ingredientOf("Rolled oats", 1.5, "cup").t).toBe("1½ cups rolled oats"); expect(ingredientOf("Salt", 0, "g").t).toBe("Salt"); expect(knownFood("Onion, sliced")?.name).toBe("Onion");
    expect(suggestIngredients("chick").map(food => food.name)).toContain("Chicken breast fillets"); expect(containsOf(["Rolled oats", "Boerewors", "Coconut milk", "My own pesto"])).toEqual(["gluten", "tree nuts", "soya"]);
  });
  it("works out a serving from foods it knows, and names the ones it doesn't", () => {
    const { per, counted, missing } = perServing([{ n: "Stiff pap", g: 500 }, { n: "Magic dust", g: 10 }, { n: "", g: 0 }], 2); expect(per[0]).toBe(298); expect([counted, missing]).toEqual([1, ["Magic dust"]]);
  });
  it("comes to what our own recipes were worked out to", () => { let compared = 0; for (const recipe of OUR_RECIPES) { const names = recipe.ingredients.map(item => item.t.replace(/^(a pinch of|half an?|a quarter of an?|[\d.¼½¾]+( g| ml| (tea|table)spoons?)?) /, "")), known = names.every(name => knownFood(name)); if (!known) continue; compared++; const own = perServing(recipe.ingredients.map((item, i) => ({ n: names[i], g: item.g })), recipe.servings).per[0]; expect(Math.abs(own - recipe.per[0]), recipe.title).toBeLessThan(recipe.per[0] * .03 + 3); } expect(compared).toBeGreaterThan(20); });
  it("searches, filters and leaves out exactly like our own", () => {
    const more = [asOurs(RECIPE)], names = (query: string, want = {}) => findOurRecipes(query, want, more).map(recipe => recipe.title);
    expect(names("")[0]).toBe(RECIPE.data.title); expect(names("thandi")).toEqual([RECIPE.data.title]); expect(names("peanut")[0]).toBe(RECIPE.data.title); expect(names("", { avoid: readAvoided("peanuts") })).not.toContain(RECIPE.data.title); expect(names("", { avoid: readAvoided("chicken") })).not.toContain(RECIPE.data.title); expect(names("", { maxReadyTime: 20 })).not.toContain(RECIPE.data.title); expect(names("", { maxCost: 1000 })).not.toContain(RECIPE.data.title);
  });
  it("can be shopped for", () => { const list = shoppingList([{ ingredients: toDish(showCoachRecipe(RECIPE))!.ingredients, portions: 2 }]); expect(list.map(line => [line.name, line.qty])).toEqual([["Chicken breast fillets", "300 g"], ["Peanut butter", "30 g"], ["Egg", "2"]]); });
});
describe("invitations", () => {
  beforeEach(() => localStorage.clear());
  it("reads a code however it is typed, and links to it", () => { expect(cleanCode(" bcd-f2 3x")).toBe("BCDF23"); expect(showCode("BCDF23")).toBe("BCD F23"); expect(joinLink("BCDF23")).toMatch(/\/join\/BCDF23$/); expect(inviteText("Kilojoy", "BCDF23", "Thandi")).toContain("BCD F23"); });
  it("waits a day for someone to finish signing up, and no longer", () => { keepInvitation("BCDF23"); expect(waitingInvitation()).toBe("/join/BCDF23"); expect(waitingInvitation(Date.now() + 9e7)).toBeNull(); dropInvitation(); expect(waitingInvitation()).toBeNull(); localStorage.setItem("fitx-invitation", JSON.stringify({ code: "../x", at: Date.now() })); expect(waitingInvitation()).toBeNull(); });
});
