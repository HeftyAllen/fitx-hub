import rows from "./our-recipes.json";
import { findMatches, index, wordsOf } from "./match";
import { findStaple, STAPLES } from "./sa-prices";

/**
 * Kilojoy's own recipes: no daily limit, there without a signal, and nobody else's to take away.
 * Written in scripts/foods/recipes.txt. Diets and allergens are worked out there from what each ingredient is.
 */
export interface OurIngredient { k: string; t: string; n: string; a: number; u: string; c: string; g: number }
export interface OurRecipe { id: string; title: string; also: string; type: string; cuisine: string; minutes: number; servings: number; dish: string; tone: string; per: number[]; diets: string[]; contains: string[]; ingredients: OurIngredient[]; steps: string[] }
export const OUR_RECIPES = rows as OurRecipe[];
const byId = new Map(OUR_RECIPES.map(recipe => [recipe.id, recipe]));
export const isOurs = (id: unknown) => typeof id === "string" && id.startsWith("fitx-");
export const ourRecipe = (id: unknown) => typeof id === "string" ? byId.get(id) ?? null : null;

/** Rough weight of one, for things the shop sells whole. */
const ONE: Record<string, number> = { Eggs: 52, "Bread rolls": 50, Avocado: 150, Cabbage: 1200, Lettuce: 300, Spinach: 250, Cucumber: 300 };
/** Tinned tomatoes have no official price of their own; fresh ones are the closest. */
const PRICED_AS: Record<string, string> = { tintom: "Tomatoes" };
const saved = new Map<string, number | null>();
/** What the food in one serving costs, to the nearest R5, or null when too much of it has no official price. */
export function costPerServing(recipe: OurRecipe): number | null {
  if (!isOurs(recipe.id)) return null;
  if (saved.has(recipe.id)) return saved.get(recipe.id)!;
  let rand = 0, weight = 0, known = 0;
  for (const item of recipe.ingredients) {
    weight += item.g; const staple = PRICED_AS[item.k] ? STAPLES.find(row => row.name === PRICED_AS[item.k])! : findStaple(item.n); if (!staple) continue;
    const [size, price] = staple.packs[0]; known += item.g;
    // A stock cube makes half a litre, which is how the official price is given.
    rand += /stock$/.test(item.k) ? item.a * 500 * price / size : (staple.unit === "each" ? item.g / (ONE[staple.name] ?? 100) : item.g) * price / size;
  }
  const cost = known / weight >= .85 ? Math.max(5, Math.round(rand / recipe.servings / 5) * 5) : null; saved.set(recipe.id, cost); return cost;
}

/** In the shape the rest of the app already reads, so saving, logging, planning and shopping all work the same. */
export function asRecipe(recipe: OurRecipe) {
  const [calories, protein, carbs, fat, fibre] = recipe.per;
  return { id: recipe.id, title: recipe.title, image: "", readyInMinutes: recipe.minutes, servings: recipe.servings, diets: recipe.diets, dishTypes: [recipe.type], cuisines: [recipe.cuisine], contains: recipe.contains, cost: costPerServing(recipe),
    nutrition: { nutrients: [["Calories", calories, "kcal"], ["Protein", protein, "g"], ["Carbohydrates", carbs, "g"], ["Fat", fat, "g"], ["Fiber", fibre, "g"]].map(([name, amount, unit]) => ({ name, amount, unit })) },
    extendedIngredients: recipe.ingredients.map(item => ({ name: item.n, original: item.t, aisle: item.c, amount: item.a, unit: item.u, measures: { metric: { amount: item.a, unitShort: item.u } } })),
    analyzedInstructions: [{ steps: recipe.steps.map((step, i) => ({ number: i + 1, step })) }] };
}

/** What people type for something they can't have, and what that rules out. Anything else is looked for among the ingredients. */
const AVOID: [RegExp, string][] = [[/^(dairy|milk|cows? milk|lactose|casein|whey|cheese|cream|yogh?urt|amasi|maas)$/, "milk"], [/^(eggs?)$/, "egg"], [/^(gluten|wheat|coeliac|celiac|rye|barley|flour)$/, "gluten"], [/^(peanuts?|groundnuts?)$/, "peanuts"], [/^(tree nuts?|almonds?|cashews?|walnuts?|pecans?|macadamias?)$/, "tree nuts"],
  [/^(soya?|soybeans?|soya beans?)$/, "soya"], [/^(sesame|tahini)$/, "sesame"], [/^(mustard)$/, "mustard"], [/^(fish)$/, "fish"], [/^(shellfish|crustaceans?|prawns?|shrimps?|crab|seafood)$/, "shellfish"]];
/** One word people use for several foods. Boerewors is in both: shops may use beef, pork or lamb. */
const PORK = ["pork", "bacon", "ham", "gammon", "boerewors"], RED = ["beef", "mince", "steak", "biltong", "boerewors", "lamb", "mutton", "tripe"], POULTRY = ["chicken"];
const GROUPS: [RegExp, string[]][] = [[/^(pork|pig|bacon|ham|haram)$/, PORK], [/^beef$/, RED.filter(word => word !== "lamb" && word !== "mutton")], [/^(lamb|mutton)$/, ["lamb", "mutton", "boerewors"]], [/^red meat$/, [...RED, ...PORK]], [/^meat$/, [...RED, ...PORK, ...POULTRY]], [/^(chicken|poultry)$/, POULTRY],
  [/^(chill?i|chill?ies|spicy|spice|spicy food|hot food)$/, ["chilli", "peri-peri", "atchar", "curry powder"]], [/^(alcohol|wine|beer)$/, ["wine", "beer", "brandy"]], [/^sugar$/, ["sugar", "honey", "jam", "chutney"]]];
export function readAvoided(typed = "") {
  const allergens = new Set<string>(), words: string[] = [], unknown: string[] = [];
  for (const part of typed.toLowerCase().replace(/-/g, " ").split(/[,;/]|\band\b|\bor\b/).map(text => text.replace(/\b(no|free|allergy|allergic|to|intolerant|intolerance|products?)\b/g, " ").replace(/\s+/g, " ").trim()).filter(Boolean)) {
    if (/^nuts?$/.test(part)) { allergens.add("peanuts"); allergens.add("tree nuts"); continue; }
    const found = AVOID.filter(([test]) => test.test(part)); found.forEach(([, name]) => allergens.add(name)); if (part === "seafood") allergens.add("fish");
    if (found.length) continue;
    const group = GROUPS.find(([test]) => test.test(part)); if (group) { words.push(...group[1]); continue; }
    const word = part.replace(/(ies|es|s)$/, ""), hit = OUR_RECIPES.some(recipe => has(recipe, word)); (hit ? words : unknown).push(hit ? word : part);
  }
  return { allergens, words, unknown };
}
/** Soya mince is not meat, and butternut is not nuts or butter. */
const has = (recipe: OurRecipe, word: string) => recipe.ingredients.some(item => { const text = `${item.t} ${item.n}`.toLowerCase(); return text.includes(word) && !(word === "mince" && /soya mince/.test(text)) && !(word === "ham" && !/\bham\b/.test(text)); });

export interface OurFilters { diet?: string; type?: string; cuisine?: string; maxReadyTime?: number; maxCalories?: number; minProtein?: number; maxCost?: number; avoid?: ReturnType<typeof readAvoided> }
const DIET: Record<string, (recipe: OurRecipe) => boolean> = { keto: recipe => recipe.diets.includes("ketogenic"), "low carb": recipe => recipe.per[2] - recipe.per[4] <= 20, "high protein": recipe => recipe.per[1] >= 30 };
const suits = (recipe: OurRecipe, want: OurFilters) => (!want.diet || (DIET[want.diet]?.(recipe) ?? recipe.diets.includes(want.diet))) && (!want.type || recipe.type === want.type) && (!want.cuisine || recipe.cuisine === want.cuisine || (want.cuisine === "south african" && (recipe.cuisine === "cape malay" || recipe.cuisine === "durban")))
  && (!want.maxReadyTime || recipe.minutes <= want.maxReadyTime) && (!want.maxCalories || recipe.per[0] <= want.maxCalories) && (!want.minProtein || recipe.per[1] >= want.minProtein) && (!want.maxCost || (costPerServing(recipe) ?? Infinity) <= want.maxCost)
  && (!want.avoid || (!recipe.contains.some(name => want.avoid!.allergens.has(name)) && !want.avoid.words.some(word => has(recipe, word))));
const TITLES = index(OUR_RECIPES, recipe => recipe.title), ALL = index(OUR_RECIPES, recipe => `${recipe.title} ${recipe.also} ${recipe.cuisine} ${recipe.type} ${recipe.diets.join(" ")} ${recipe.ingredients.map(item => item.n).join(" ")}`);
const FILLER = new Set(["and", "with", "a", "the", "recipe", "recipes", "for", "in", "of", "some", "easy"]);
/** `more` is what coaches wrote. It goes first, and every filter holds for it too. */
export function findOurRecipes(query: string, want: OurFilters = {}, more: OurRecipe[] = []): OurRecipe[] {
  const typed = wordsOf(query).filter(word => !FILLER.has(word)).join(" "); if (!typed) return [...more, ...OUR_RECIPES].filter(recipe => suits(recipe, want));
  const theirs = more.length ? index(more, recipe => `${recipe.title} ${recipe.also} ${recipe.type} ${recipe.diets.join(" ")} ${recipe.ingredients.map(item => item.n).join(" ")}`) : [];
  return [...new Set([...findMatches(typed, theirs, 60, 0), ...findMatches(typed, TITLES, 200), ...findMatches(typed, ALL, 200, 0)])].filter(recipe => suits(recipe, want));
}
export const suggestOurRecipes = (typed: string, limit = 5) => { const named = findMatches(typed, TITLES, limit); return named.length ? named : findMatches(typed, ALL, limit, 0); };
