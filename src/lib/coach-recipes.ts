import { useQuery } from "@tanstack/react-query";
import { auth } from "@/lib/firebase";
import { usingPostgres } from "@/lib/data/firestore";
import { databaseCall } from "@/lib/data/live";
import { asRecipe, type OurRecipe } from "./our-recipes";
import { LOCAL_FOODS } from "./local-foods";
import { findMatches, index } from "./match";
import raw from "./raw-foods.json";

/** Recipes written by coaches. `t` is the line as it reads, `n` the food in it and `g` its weight, 0 when that can't be known. `q` and `u` are the amount as the coach wrote it. */
export interface CoachIngredient { t: string; n: string; g: number; q: number; u: Unit }
export interface CoachRecipeData { title: string; note: string; type: string; minutes: number; servings: number; ingredients: CoachIngredient[]; steps: string[]; per: number[]; diets: string[]; contains: string[]; photo: string }
export interface CoachRecipe { id: string; by: string; /** Only for the member's own coach. */ coach?: string | null; mine: boolean; yours: boolean; everyone: boolean; published: boolean; data: CoachRecipeData }
export const RECIPE_TYPES = [["breakfast", "Breakfast"], ["main course", "Lunch or dinner"], ["salad", "Salad"], ["soup", "Soup"], ["snack", "Snack"], ["side dish", "Side dish"], ["dessert", "Dessert"]] as const;
export const RECIPE_DIETS = [["vegetarian", "Vegetarian"], ["vegan", "Vegan"], ["pescetarian", "Pescatarian"], ["gluten free", "Gluten free"], ["dairy free", "Dairy free"]] as const;
export const ALLERGENS = ["milk", "egg", "gluten", "peanuts", "tree nuts", "soya", "sesame", "mustard", "fish", "shellfish"] as const;

const ask = <T,>(name: string, args: Record<string, unknown> = {}) => databaseCall(auth)(name, args) as Promise<T>;
export const coachRecipes = {
  list: (mine = false) => ask<CoachRecipe[]>("fitx_recipes", { p_mine: mine }),
  save: (id: string, data: CoachRecipeData, everyone: boolean, published: boolean) => ask<null>("fitx_recipe_save", { p_id: id, p_data: JSON.stringify(data), p_everyone: everyone, p_published: published }),
  remove: (id: string) => ask<null>("fitx_recipe_remove", { p_id: id }),
};
/** What this member's coaches wrote, and what coaches shared with everyone. */
export const useCoachRecipes = (uid: string | undefined) => useQuery({ queryKey: ["coach-recipes", uid], queryFn: () => coachRecipes.list(), enabled: usingPostgres && !!uid, staleTime: 3e5, retry: 1 });

const MARK = "coach-";
export const isCoachRecipe = (id: unknown) => typeof id === "string" && id.startsWith(MARK);
export const coachRecipeId = (id: string) => id.slice(MARK.length);
/** The same shape as Kilojoy's own, so search, filters and "leave out" treat them exactly alike. */
export const asOurs = ({ id, by, data }: CoachRecipe): OurRecipe => ({ id: MARK + id, title: data.title, also: by, type: data.type, cuisine: "", minutes: data.minutes, servings: data.servings, dish: "", tone: "", per: data.per, steps: data.steps,
  diets: data.diets, contains: data.contains, ingredients: data.ingredients.map(item => { const food = knownFood(item.n), whole = item.u === "", ml = food?.unit === "ml" && item.u !== "g" && !whole; return { k: "", t: item.t, n: food?.name ?? item.n, a: whole ? item.q : ml ? item.q * ML[item.u] : item.g, u: whole ? "" : ml ? "ml" : item.g ? "g" : "", c: food?.aisle ?? "", g: item.g }; }) });
export const showCoachRecipe = (recipe: CoachRecipe) => ({ ...asRecipe(asOurs(recipe)), cost: null, image: recipe.data.photo, by: recipe.by, yours: recipe.yours, note: recipe.data.note });

/** Things that sound like an allergen and aren't one. */
const NOT_IT: Record<string, RegExp> = { milk: /\b(coconut|almond|soya?|oat|rice|cashew|nut|vegan|dairy[- ]free) (milk|cream|butter|cheese|yogh?urt)|peanut butter|nut butter|butter ?beans?|butter ?nuts?( squash)?|cream of tartar|creamed corn|cocoa butter|butter lettuce/g,
  gluten: /\b(rice|maize|corn|almond|coconut|chickpea|potato|tapioca|gluten[- ]free|gf) (flour|noodles|pasta|bread|crackers|wraps?|cakes?|rolls?|oats)|cornflour|corn ?flakes|bread ?fruit/g, "tree nuts": /coconuts?|nutmeg|butter ?nuts?|doughnuts?|peanuts?/g, egg: /egg ?plants?|egg[- ]free/g, fish: /crayfish|shellfish/g, soya: /x^/g };
const SPOT: Record<(typeof ALLERGENS)[number], RegExp> = {
  milk: /\b(milk|amasi|maas|yogh?urt|cream|cheese|cheddar|feta|parmesan|mozzarella|gouda|ricotta|halloumi|paneer|butter|buttermilk|ghee|whey|protein powder|casein|custard|ice ?cream|chocolate|condensed)\b/,
  egg: /\b(eggs?|mayonnaise|mayo|meringue|egg whites?)\b/, gluten: /\b(bread|breadcrumbs?|rolls?|buns?|wraps?|tortillas?|pita|naan|roti|pasta|spaghetti|macaroni|lasagne|penne|noodles?|couscous|bulgu?r|semolina|flour|oats?|granola|muesli|wheat|weet-?bix|barley|rye|seitan|crackers?|rusks?|biscuits?|cakes?|pastry|pizza|beer|stock cubes?|soy sauce|soya sauce|soya mince|worcestershire|boerewors|sausages?)\b/,
  peanuts: /\b(peanuts?|groundnuts?|satay)\b/, "tree nuts": /\b(nuts?|almonds?|cashews?|walnuts?|pecans?|macadamias?|hazelnuts?|pistachios?|brazil nuts?|pesto|marzipan|nutella)\b/, soya: /\b(soya?|tofu|tempeh|edamame|miso|soy ?beans?|boerewors|stock cubes?|bread|breadcrumbs?|toast|buns?|rolls?|mayonnaise|mayo|granola|muesli|chocolate|protein powder|whey( protein)?)\b/,
  sesame: /\b(sesame|tahini|hummus|houmous)\b/, mustard: /\b(mustard|curry( powder)?|masala|atch?ar|achar|mayonnaise|mayo|piccalilli)\b/, fish: /\b(fish|hake|salmon|snoek|tuna|pilchards?|sardines?|anchov(y|ies)|kingklip|trout|haddock|mackerel|worcestershire)\b/, shellfish: /\b(prawns?|shrimps?|crab|mussels?|oysters?|calamari|squid|crayfish|lobster|shellfish)\b/ };
/** The allergens the ingredients show. It errs on the side of naming one too many, and the coach has the last word. */
export function allergensIn(lines: string[]): string[] {
  const text = lines.map(line => ` ${line.toLowerCase()} `);
  return ALLERGENS.filter(name => text.some(line => SPOT[name].test(NOT_IT[name] ? line.replace(NOT_IT[name], " ") : line)));
}
const MEAT = /\b(beef|mince|steak|biltong|droewors|boerewors|lamb|mutton|pork|bacon|ham|gammon|chicken|turkey|ostrich|venison|tripe|liver|sausages?|polony|viennas?|salami|gelatine?)\b/;
/** Why a diet can't be claimed, in words, or nothing when it can. */
export function dietClash(diet: string, contains: string[], lines: string[]): string {
  const text = lines.join(" ; ").toLowerCase(), veg = text.replace(/\b(soya?|vegan|vegetarian|veggie|plant[- ]based|mushroom) (mince|sausages?|steak|chicken|burgers?)/g, " "), meat = veg.match(MEAT)?.[0], has = (...names: string[]) => names.find(name => contains.includes(name));
  if (diet === "gluten free") return has("gluten") ?? ""; if (diet === "dairy free") return has("milk") ?? "";
  if (meat) return meat; if (diet === "vegetarian") return has("fish", "shellfish") ?? "";
  return diet === "vegan" ? has("milk", "egg", "fish", "shellfish") ?? text.match(/\bhoney\b/)?.[0] ?? "" : "";
}

/** What a kitchen measures with. "" counts whole ones, such as 2 onions. */
export const UNITS = [["g", "g"], ["ml", "ml"], ["cup", "cups"], ["tbsp", "tbsp"], ["tsp", "tsp"], ["", "whole"]] as const;
export type Unit = (typeof UNITS)[number][0];
const ML: Record<string, number> = { ml: 1, tsp: 5, tbsp: 15, cup: 250 };
type Raw = [name: string, per100: number[], unit: string, size: number, many: string, aisle: string, contains: string[], animal: string];
export interface KnownFood { name: string; per100: number[]; unit: string; size: number; many: string; aisle: string; contains?: string[]; animal?: string; cup?: number }
/** Raw ingredients first, as they go into the pot, then ready-made and cooked food. */
const KNOWN: KnownFood[] = (raw as Raw[]).map(([name, per100, unit, size, many, aisle, contains, animal]) => ({ name, per100, unit, size, many, aisle, contains, animal }));
KNOWN.push(...LOCAL_FOODS.filter(food => !KNOWN.some(own => own.name.toLowerCase() === food.name.toLowerCase())).map(food => ({ name: food.name, per100: food.per100, unit: food.unit, size: 1, many: "", aisle: "other", cup: food.sizes.find(([label]) => label === "1 cup")?.[1] })));
const FOODS = new Map(KNOWN.map(food => [food.name.toLowerCase(), food])), NAMES = index(KNOWN, food => food.name, food => food.contains ? -1 : 0);
export const suggestIngredients = (typed: string, limit = 6) => typed.trim().length < 2 ? [] : findMatches(typed, NAMES, limit);
/** "Onion, finely chopped" is still an onion. */
export function knownFood(name: string): KnownFood | undefined {
  const parts = name.trim().toLowerCase().split(",");
  for (let i = parts.length; i > 0; i--) { const food = FOODS.get(parts.slice(0, i).join(",").trim()); if (food) return food; }
  return undefined;
}
/** Grams in one millilitre, for dry and thick things people scoop. Anything else is taken as 0.6, like most flour and grain. */
const SCOOP: [RegExp, number][] = [[/oats|granola|flakes/, .38], [/spinach|lettuce|herbs|leaves|coriander|parsley|crisps/, .15], [/flour|meal|cocoa|crumbs|powder|whey/, .5], [/cheese|cheddar|mozzarella|parmesan|cabbage|broccoli|cauliflower|mushroom/, .42], [/sugar|rice|couscous|samp|lentils|salt|quinoa/, .8], [/peanut butter|yoghurt|cottage|cream|custard|hummus|tahini|sauce|paste|beans|chickpeas|tomatoes|chutney|atchar|mustard|mayo/, 1], [/honey|jam|syrup/, 1.4]];
/** What an amount weighs, without the bone, or 0 when it can't be known. */
export function gramsOf(name: string, amount: number, unit: Unit): number {
  const food = knownFood(name); if (!(amount > 0)) return 0;
  if (unit === "g") return amount * (food?.unit === "g" ? food.size : 1);
  if (unit === "") return food?.unit === "each" ? amount * food.size : 0;
  const per = food?.unit === "ml" ? food.size : food?.cup ? food.cup / 250 : food?.unit === "each" ? 0 : SCOOP.find(([test]) => test.test(name.toLowerCase()))?.[1] ?? .6;
  return amount * ML[unit] * per;
}
const FRACTION: Record<string, string> = { "0.25": "¼", "0.5": "½", "0.75": "¾" }, number = (n: number) => { const whole = Math.floor(n), part = FRACTION[String(Math.round((n - whole) * 100) / 100)]; return part ? `${whole || ""}${part}` : String(Math.round(n * 100) / 100); };
/** "2 cups rolled oats", the way a recipe says it. */
export function lineOf(name: string, amount: number, unit: Unit): string {
  const text = name.trim(), food = knownFood(text), said = /^[A-Z][a-z]/.test(text) && food && !/^(Greek|Swiss|Worcestershire|Parmesan)/.test(text) ? text[0].toLowerCase() + text.slice(1) : text; if (!(amount > 0)) return text;
  if (unit === "") return `${number(amount)} ${amount > 1 && food?.many ? food.many + text.slice(food.name.length) : said}`;
  const words = { g: "g", ml: "ml", cup: amount > 1 ? "cups" : "cup", tbsp: amount > 1 ? "tablespoons" : "tablespoon", tsp: amount > 1 ? "teaspoons" : "teaspoon" }[unit];
  return `${number(amount)} ${words} ${said}`;
}
export const ingredientOf = (name: string, amount: number, unit: Unit): CoachIngredient => ({ t: lineOf(name, amount, unit).slice(0, 160), n: name.trim(), g: Math.round(gramsOf(name, amount, unit) * 10) / 10, q: amount > 0 ? amount : 0, u: unit });
/** Known ingredients say what is in them; the rest is read from their name. */
export const containsOf = (names: string[]) => { const found = new Set(names.flatMap(name => knownFood(name)?.contains ?? allergensIn([name]))); return ALLERGENS.filter(name => found.has(name)); };
/** Calories, protein, carbs, fat and fibre in one serving, from the ingredients we know the weight and make-up of. */
export function perServing(ingredients: { n: string; g: number }[], servings: number) {
  const named = ingredients.filter(item => item.n.trim()), counted = named.filter(item => item.g > 0 && knownFood(item.n)), sum = [0, 0, 0, 0, 0];
  for (const item of counted) knownFood(item.n)!.per100.forEach((value, i) => { sum[i] += value * item.g / 100; });
  return { per: sum.map((value, i) => { const each = value / Math.max(1, servings); return i ? Math.round(each * 10) / 10 : Math.round(each); }), counted: counted.length, missing: named.filter(item => !counted.includes(item)).map(item => item.n) };
}
