/* Recipes: search, details and weekly plans. Answers are kept on the device for a day, and shared between members on
 * the server, so the recipe service is asked as little as possible. */
import { catalog } from "./catalog";
import { buildWeek, toDish, type BuiltDay, type DayTargets, type Dish } from "./meal-builder";

const CACHE_TTL          = 24 * 60 * 60 * 1000;   // 24h
const RECENT_FOODS_KEY   = "spoon_recent_foods_v1";
const MEAL_PLAN_THROTTLE = "spoon_mealplan_lastgen_v1";

/* ────────────── CACHE ────────────── */
function cacheGet<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const { data, ts } = JSON.parse(raw);
    if (Date.now() - ts > CACHE_TTL) {
      localStorage.removeItem(key);
      return null;
    }
    return data as T;
  } catch { return null; }
}

function cacheSet(key: string, data: any) {
  try { localStorage.setItem(key, JSON.stringify({ data, ts: Date.now() })); }
  catch (e) {
    // localStorage full → drop oldest spoon_cache entries
    try {
      Object.keys(localStorage)
        .filter(k => k.startsWith("spoon_cache_"))
        .slice(0, 20)
        .forEach(k => localStorage.removeItem(k));
      localStorage.setItem(key, JSON.stringify({ data, ts: Date.now() }));
    } catch { /* give up */ }
  }
}

/* ────────────── RECIPES ────────────── */
async function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const saved = cacheGet<T>(key);
  if (saved) return saved;
  const data = await load();
  cacheSet(key, data);
  return data;
}

export async function searchRecipes(query: string, filters: {
  diet?: string; cuisine?: string; maxCalories?: number; maxReadyTime?: number; type?: string; intolerances?: string; number?: number; sort?: string;
} = {}) {
  const params = { query: query || "", number: 24, ...filters };
  return cached<any>(`spoon_cache_search_${JSON.stringify(params)}`, () => catalog("recipes.search", params));
}

export async function getRecipeById(id: number) {
  return cached<any>(`spoon_cache_recipe_${id}`, () => catalog("recipes.get", { id }));
}

/* ────────────── WEEKLY MEAL PLAN ────────────── */
export function canGenerateMealPlan(): { ok: boolean; nextAvailable?: string } {
  try {
    const raw = localStorage.getItem(MEAL_PLAN_THROTTLE);
    if (!raw) return { ok: true };
    const last = parseInt(raw, 10);
    const elapsed = Date.now() - last;
    const limit = 24 * 60 * 60 * 1000;
    if (elapsed >= limit) return { ok: true };
    const ms = limit - elapsed;
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    return { ok: false, nextAvailable: `${h}h ${m}m` };
  } catch { return { ok: true }; }
}

const DAY_SHARE = { breakfast: 0.25, main: 0.375 };
/** A week that follows the member's calories, protein and fat, not only their calories. */
export async function generateMealPlan(target: DayTargets, opts: { diet?: string; intolerances?: string } = {}): Promise<{ week: Record<string, BuiltDay> }> {
  const throttle = canGenerateMealPlan();
  if (!throttle.ok) throw new Error(`MEAL_PLAN_THROTTLED:${throttle.nextAvailable}`);
  // Rounded, so members with similar targets share the same saved search.
  const five = (value: number) => Math.max(5, Math.round(value / 5) * 5);
  const find = async (params: Record<string, unknown>) => (await catalog<{ results?: unknown[] }>("recipes.search", { ...opts, ingredients: true, ...params })).results?.map(toDish).filter((dish): dish is Dish => !!dish) ?? [];
  const wide = { breakfast: { type: "breakfast", number: 30 }, main: { type: "main course", number: 60 } };
  let [breakfasts, mains] = await Promise.all([
    find({ ...wide.breakfast, minProtein: five(Math.min(20, target.protein * DAY_SHARE.breakfast / 2)), maxFat: five(target.fat * DAY_SHARE.breakfast) }),
    find({ ...wide.main, minProtein: five(Math.min(35, target.protein * DAY_SHARE.main / 1.5)), maxFat: five(target.fat * DAY_SHARE.main) }),
  ]);
  // Strict diets can leave too little to choose from, so look again without the protein and fat limits.
  if (breakfasts.length < 4) breakfasts = await find(wide.breakfast);
  if (mains.length < 8) mains = await find(wide.main);
  const week = buildWeek(breakfasts, mains, target);
  if (!Object.keys(week).length) throw new Error("NO_RECIPES");
  return { week };
}
/** Called once the plan is saved, so a failed save does not use up the day's plan. */
export function countMealPlan() { try { localStorage.setItem(MEAL_PLAN_THROTTLE, String(Date.now())); } catch { /* ignore */ } }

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
