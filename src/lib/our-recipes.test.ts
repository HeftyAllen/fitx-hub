import { describe, expect, it, vi } from "vitest";
import { asRecipe, costPerServing, findOurRecipes, OUR_RECIPES, ourRecipe, readAvoided } from "./our-recipes";
import { shoppingList, toDish } from "./meal-builder";

vi.mock("@/lib/firebase", () => ({ auth: {} }));
const names = (query: string, filters = {}) => findOurRecipes(query, filters).map(recipe => recipe.title), text = (id: string) => ourRecipe(id)!.ingredients.map(item => `${item.t} ${item.n}`).join("; ").toLowerCase();
/** Read from the written ingredients, not from the tags, so a wrong tag is caught. */
const SPOT: [allergen: string, words: RegExp][] = [
  ["milk", /\b(milk|amasi|yoghurt|cream|cheese|cheddar|feta|parmesan|butter|buttermilk|whey|chocolate)\b/], ["egg", /\b(eggs?|mayonnaise)\b/], ["gluten", /\b(bread|breadcrumbs|roll|rolls|wrap|wraps|pasta|couscous|flour|oats|wheat|stock cube|soy sauce|worcestershire|boerewors)\b/],
  ["peanuts", /\bpeanuts?\b/], ["tree nuts", /\balmonds?\b/], ["soya", /\b(soya|soy|boerewors|stock cube|bread)\b/], ["sesame", /\b(sesame|tahini)\b/], ["fish", /\b(hake|salmon|snoek|pilchards|tuna|worcestershire)\b/], ["shellfish", /\bprawns?\b/], ["mustard", /\b(mustard|curry powder|garam masala|mayonnaise)\b/]];
const NOT_IT = /coconut milk|peanut butter|butter beans?|butternut|dry mustard|cornflour|creamed/g;
describe("Kilojoy's own recipes", () => {
  it("has more than 110, all complete", () => {
    expect(OUR_RECIPES.length).toBeGreaterThan(110); expect(new Set(OUR_RECIPES.map(recipe => recipe.id)).size).toBe(OUR_RECIPES.length);
    for (const recipe of OUR_RECIPES) { expect(recipe.steps.length, recipe.title).toBeGreaterThan(1); expect(recipe.ingredients.length, recipe.title).toBeGreaterThan(2); const [kcal, protein, carbs, fat, fibre] = recipe.per; expect(Math.abs(protein * 4 + carbs * 4 + fat * 9 - kcal), recipe.title).toBeLessThan(25 + kcal * .13 + fibre * 2); }
  });
  it("names every allergen the ingredients show", () => {
    const missed = OUR_RECIPES.flatMap(recipe => SPOT.filter(([name, words]) => words.test(text(recipe.id).replace(NOT_IT, found => name === "peanuts" && found === "peanut butter" ? "peanuts" : " ").replace(name === "soya" ? /bread flour/g : /^$/, " ")) && !recipe.contains.includes(name)).map(([name]) => `${recipe.title}: ${name}`));
    expect(missed).toEqual([]);
  });
  it("never calls a dish vegetarian, vegan or halved in carbs when it is not", () => {
    for (const recipe of OUR_RECIPES) {
      const all = text(recipe.id).replace(NOT_IT, " ").replace(/soya mince/g, " ");
      if (recipe.diets.includes("vegetarian")) expect(all, recipe.title).not.toMatch(/\b(beef|lamb|pork|chicken|bacon|ham|boerewors|mince|tripe|biltong|steak|hake|tuna|snoek|pilchards|salmon|prawns)\b/);
      if (recipe.diets.includes("vegan")) expect(all, recipe.title).not.toMatch(/\b(eggs?|milk|amasi|yoghurt|cream|cheese|feta|butter|honey|mayonnaise)\b/);
      if (recipe.diets.includes("ketogenic")) expect(recipe.per[2] - recipe.per[4], recipe.title).toBeLessThanOrEqual(12.1);
    }
  });
  it("finds dishes by name, local name, ingredient and diet, and forgives a slip", () => {
    expect(names("bobotie")).toEqual(["Bobotie"]); expect(names("tripe")).toContain("Mogodu"); expect(names("magwinya")[0]).toMatch(/vetkoek/i); expect(names("lucky star").every(name => /pilchard/i.test(name))).toBe(true);
    expect(names("chicken").length).toBeGreaterThan(12); expect(names("chikcen curry").length).toBeGreaterThan(0); expect(names("vegan").every(name => OUR_RECIPES.find(recipe => recipe.title === name)!.diets.includes("vegan"))).toBe(true); expect(names("zzzz")).toEqual([]);
  });
  it("filters by time, calories, protein, cost and style", () => {
    expect(findOurRecipes("", { maxReadyTime: 15 }).every(recipe => recipe.minutes <= 15)).toBe(true); expect(findOurRecipes("", { maxCost: 20, type: "main course" }).length).toBeGreaterThan(12); expect(findOurRecipes("", { minProtein: 30 }).length).toBeGreaterThan(25); expect(names("", { cuisine: "south african" })).toContain("Bobotie");
    expect(names("", { diet: "keto" }).length).toBeGreaterThan(8); expect(names("", { diet: "low carb" }).length).toBeGreaterThan(12);
  });
  it("leaves out what someone can't have, however they write it", () => {
    const avoid = readAvoided("Dairy, peanut and no eggs"); expect([...avoid.allergens].sort()).toEqual(["egg", "milk", "peanuts"]); expect(findOurRecipes("", { avoid }).some(recipe => recipe.contains.some(name => ["milk", "peanuts", "egg"].includes(name)))).toBe(false);
    expect([...readAvoided("nuts").allergens].sort()).toEqual(["peanuts", "tree nuts"]); expect([...readAvoided("seafood").allergens].sort()).toEqual(["fish", "shellfish"]); expect(readAvoided("mushrooms").words).toEqual(["mushroom"]); expect(names("", { avoid: readAvoided("mushrooms") })).not.toContain("Beef potjie"); expect(readAvoided("penuts").unknown).toEqual(["penuts"]); expect(readAvoided("").unknown).toEqual([]);
  });
  it("knows that pork is also bacon and boerewors, and that meat is all of it", () => {
    const left = (typed: string) => findOurRecipes("", { avoid: readAvoided(typed) }).map(recipe => text(recipe.id));
    for (const row of left("pork")) expect(row).not.toMatch(/\b(pork|bacon|ham|boerewors)\b/); for (const row of left("no beef")) expect(row).not.toMatch(/\b(beef|steak|biltong|tripe)\b/);
    const meatless = left("meat"); expect(meatless.length).toBeGreaterThan(40); for (const row of meatless) expect(row.replace(/soya mince/g, "")).not.toMatch(/\b(beef|mince|lamb|pork|bacon|boerewors|chicken|biltong|tripe)\b/); expect(meatless.some(row => /soya mince/.test(row))).toBe(true);
    expect([...readAvoided("lactose-free, whey").allergens]).toEqual(["milk"]);
  });
  it("prices a serving from the official averages, or says nothing", () => {
    const costs = OUR_RECIPES.map(costPerServing), known = costs.filter((cost): cost is number => cost !== null); expect(known.length / costs.length).toBeGreaterThan(.6); expect(Math.min(...known)).toBeGreaterThanOrEqual(5); expect(Math.max(...known)).toBeLessThan(80); expect(costPerServing(ourRecipe("fitx-prawn-curry-with-rice")!)).toBeNull();
  });
  it("works with the shopping list and planner as they are", () => {
    const dish = toDish(asRecipe(ourRecipe("fitx-bobotie")!))!; expect(dish).toMatchObject({ id: "fitx-bobotie", servings: 6, calories: 340 });
    const list = shoppingList([{ ingredients: dish.ingredients, portions: 6 }]); expect(list.find(line => /mince/i.test(line.name))).toMatchObject({ qty: "800 g", category: "meat" }); expect(list.find(line => line.name === "White bread")).toMatchObject({ category: "bakery", qty: "2" }); expect(list.some(line => line.category === "other")).toBe(false);
  });
  it("plans a week near the targets for every diet on offer, and refuses what it does not understand", async () => {
    const { generateMealPlan } = await import("./spoonacular"), target = { calories: 2200, protein: 140, carbs: 230, fat: 75 };
    for (const diet of ["", "vegetarian", "vegan", "dairy free", "ketogenic", "paleo", "gluten free", "whole30", "pescetarian", "primal"]) {
      const { week } = await generateMealPlan(target, { diet }), days = Object.values(week); expect(days, diet).toHaveLength(7);
      for (const day of days) expect(Math.abs(day.nutrients.calories - 2200), diet).toBeLessThan(330);
      if (diet) for (const day of days) for (const meal of day.meals) expect(ourRecipe(meal.id)!.diets, meal.title).toContain(diet);
    }
    const { week } = await generateMealPlan(target, { intolerances: "gluten, dairy" }); for (const day of Object.values(week)) for (const meal of day.meals) expect(ourRecipe(meal.id)!.contains.filter(name => name === "gluten" || name === "milk"), meal.title).toEqual([]);
    await expect(generateMealPlan(target, { intolerances: "penuts" })).rejects.toThrow("NOT_UNDERSTOOD:penuts"); await expect(generateMealPlan(target, { diet: "ketogenic", intolerances: "egg, dairy" })).rejects.toThrow("NO_RECIPES");
  });
});
