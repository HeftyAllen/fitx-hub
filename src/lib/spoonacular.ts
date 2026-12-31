/* Recipes: search, details and weekly plans. Kilojoy's own recipes answer first, always. The outside service is only asked
 * when a member chooses to look wider, and its recipes are not kept: its terms don't allow copies. */
import { catalog } from "./catalog";
import { buildWeek, toDish, type BuiltDay, type DayTargets, type Dish } from "./meal-builder";

const RECENT_FOODS_KEY   = "spoon_recent_foods_v1";
/** The collection loads with the first page that needs it, not with the app. */
const ours = () => import("./our-recipes");
try { Object.keys(localStorage).filter(key => key.startsWith("spoon_cache_") || key === "spoon_mealplan_lastgen_v1").forEach(key => localStorage.removeItem(key)); } catch { /* nothing kept */ }

export interface RecipeSearch { diet?: string; cuisine?: string; maxCalories?: number; maxReadyTime?: number; type?: string; minProtein?: number; maxCost?: number; avoid?: string; number?: number }
export async function searchRecipes(query: string, { number = 24, avoid, ...filters }: RecipeSearch = {}) {
  const { findOurRecipes, asRecipe, readAvoided } = await ours(), found = findOurRecipes(query, { ...filters, ...(avoid ? { avoid: readAvoided(avoid) } : {}) });
  return { totalResults: found.length, results: found.slice(0, number).map(asRecipe) };
}
/** Styles the outside service has no name for are left out of the question. */
const ELSEWHERE: Record<string, string> = { italian: "italian", mexican: "mexican", mediterranean: "mediterranean", asian: "asian", african: "african", portuguese: "european" };
export async function searchOnline(query: string, { diet, cuisine, maxCalories, maxReadyTime, minProtein, type, avoid }: RecipeSearch = {}) {
  const without = [avoid, diet === "dairy free" ? "dairy" : ""].filter(Boolean).join(",");
  return catalog<{ results?: any[] }>("recipes.search", { query, number: 12, ...(diet && diet !== "dairy free" ? { diet } : {}), ...(cuisine && ELSEWHERE[cuisine] ? { cuisine: ELSEWHERE[cuisine] } : {}), ...(maxCalories ? { maxCalories } : {}), ...(maxReadyTime ? { maxReadyTime } : {}), ...(minProtein ? { minProtein } : {}), ...(type ? { type } : {}), ...(without ? { intolerances: without } : {}) });
}
export async function getRecipeById(id: number | string): Promise<any> {
  if (typeof id === "string" && id.startsWith("coach-")) { const { coachRecipes, coachRecipeId, showCoachRecipe } = await import("./coach-recipes"), found = (await coachRecipes.list()).find(recipe => recipe.id === coachRecipeId(id)); return found ? showCoachRecipe(found) : null; }
  if (typeof id !== "string" || !id.startsWith("fitx-")) return catalog("recipes.get", { id });
  const { ourRecipe, asRecipe } = await ours(), recipe = ourRecipe(id); return recipe ? asRecipe(recipe) : null;
}

/* ────────────── WEEKLY MEAL PLAN ────────────── */
/** A week that follows the member's calories, protein and fat, not only their calories. */
export async function generateMealPlan(target: DayTargets, opts: { diet?: string; intolerances?: string } = {}): Promise<{ week: Record<string, BuiltDay> }> {
  const { findOurRecipes, asRecipe, readAvoided } = await ours(), avoid = readAvoided(opts.intolerances);
  // Better to stop than to plan peanuts for someone because "penuts" was not understood.
  if (avoid.unknown.length) throw new Error(`NOT_UNDERSTOOD:${avoid.unknown.join(", ")}`);
  const find = (type: string, least = 0) => findOurRecipes("", { type, avoid, ...(opts.diet ? { diet: opts.diet } : {}) }).filter(recipe => recipe.per[0] >= least).map(recipe => toDish(asRecipe(recipe))).filter((dish): dish is Dish => !!dish);
  const breakfasts = find("breakfast"), mains = [...find("main course"), ...find("salad", 330)];
  if (breakfasts.length < 2 || mains.length < 4) throw new Error("NO_RECIPES");
  // Keto swaps carbs for fat, so holding it to everyday carb and fat targets would only leave people short of food.
  const aim = opts.diet === "ketogenic" ? { ...target, carbs: 40, fat: Math.max(target.fat, (target.calories - target.protein * 4 - 160) / 9) } : target;
  return { week: buildWeek(breakfasts, mains, aim) };
}

/* ────────────── RECENT FOODS (zero-API repeat entries) ────────────── */
export interface RecentFood {
  id: string;        // ingredient id or recipe id (stringified)
  name: string;
  image?: string;
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  amount?: number;
  unit?: string;
  meal?: string;
  lastUsed: number;  // epoch ms
  uses: number;
}

export function getRecentFoods(uid: string | null, limit = 12): RecentFood[] {
  if (!uid) return [];
  try {
    const raw = localStorage.getItem(`${RECENT_FOODS_KEY}_${uid}`);
    if (!raw) return [];
    const list = JSON.parse(raw) as RecentFood[];
    return list.sort((a, b) => b.lastUsed - a.lastUsed).slice(0, limit);
  } catch { return []; }
}

export function pushRecentFood(uid: string | null, food: Omit<RecentFood, "lastUsed" | "uses">) {
  if (!uid) return;
  try {
    const key = `${RECENT_FOODS_KEY}_${uid}`;
    const existing = getRecentFoods(uid, 50);
    const idx = existing.findIndex(f => f.id === food.id);
    if (idx >= 0) {
      existing[idx] = { ...existing[idx], ...food, lastUsed: Date.now(), uses: existing[idx].uses + 1 };
    } else {
      existing.unshift({ ...food, lastUsed: Date.now(), uses: 1 });
    }
    localStorage.setItem(key, JSON.stringify(existing.slice(0, 50)));
  } catch { /* ignore */ }
}
