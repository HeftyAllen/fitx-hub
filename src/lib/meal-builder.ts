export interface Ingredient { name: string; amount: number; unit: string; aisle?: string }
export interface Dish { id: number | string; title: string; image?: string; imageType?: string; readyInMinutes?: number; servings: number; calories: number; protein: number; carbs: number; fat: number; ingredients: Ingredient[] }
/** Calories, protein, carbs and fat are for one serving; `portions` says how many to eat. */
export interface PlannedDish extends Dish { portions: number }
export interface BuiltDay { meals: PlannedDish[]; nutrients: { calories: number; protein: number; carbohydrates: number; fat: number } }
export interface DayTargets { calories: number; protein: number; carbs: number; fat: number }
const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
const PORTIONS = [1, 1.5, 2, 2.5];

const nutrient = (recipe: any, name: string) => Number(recipe?.nutrition?.nutrients?.find((item: any) => item.name === name)?.amount) || 0;
/** Keeps only what the planner and the grocery list need, so a week stays small enough to save. */
export function toDish(recipe: any): Dish | null {
  const calories = nutrient(recipe, "Calories");
  if (!recipe?.id || !recipe.title || calories < 80) return null;
  const listed = recipe.extendedIngredients ?? recipe.nutrition?.ingredients ?? [];
  return { id: recipe.id, title: recipe.title, ...(recipe.image ? { image: recipe.image } : {}), ...(recipe.imageType ? { imageType: recipe.imageType } : {}), ...(recipe.readyInMinutes ? { readyInMinutes: recipe.readyInMinutes } : {}), servings: Math.max(1, Number(recipe.servings) || 1),
    calories, protein: nutrient(recipe, "Protein"), carbs: nutrient(recipe, "Carbohydrates"), fat: nutrient(recipe, "Fat"),
    // Amounts are for one serving, whichever list they came from.
    ingredients: listed.slice(0, 30).filter((item: any) => item?.name).map((item: any) => ({ name: String(item.nameClean || item.name).slice(0, 80),
      amount: (Number(item.measures?.metric?.amount ?? item.amount) || 0) / (recipe.extendedIngredients ? Math.max(1, Number(recipe.servings) || 1) : 1),
      unit: String(item.measures?.metric?.unitShort ?? item.unit ?? "").slice(0, 20), ...(item.aisle ? { aisle: String(item.aisle).slice(0, 60) } : {}) })) };
}

const miss = (value: number, target: number) => target > 0 ? Math.abs(value - target) / target : 0;
/** Lower is better. Calories and protein matter most, and going over on fat costs more than staying under. A day more than 8% off on calories loses to almost any other. */
function score(day: BuiltDay["nutrients"], target: DayTargets) {
  return 3 * miss(day.calories, target.calories) + 12 * Math.max(0, miss(day.calories, target.calories) - 0.08) + 2 * (day.protein < target.protein ? miss(day.protein, target.protein) : 0.3 * miss(day.protein, target.protein))
    + (day.fat > target.fat ? 1.5 : 0.4) * miss(day.fat, target.fat) + 0.4 * miss(day.carbohydrates, target.carbs);
}
/**
 * Picks real recipes and portion sizes for each day so that
 * protein and fat land near the member's own targets too. A recipe is used at most twice in a week, or three times when a diet leaves few to choose from.
 */
export function buildWeek(breakfasts: Dish[], mains: Dish[], target: DayTargets, random: () => number = Math.random): Record<string, BuiltDay> {
  if (!breakfasts.length || mains.length < 2) return {};
  const used = new Map<Dish["id"], number>(), week: Record<string, BuiltDay> = {};
  const pick = (list: Dish[], limit: number) => { const free = list.filter(dish => (used.get(dish.id) ?? 0) < limit); const from = free.length ? free : list; return from[Math.floor(random() * from.length)]; };
  const most = mains.length < 12 ? 3 : 2;
  for (const name of DAYS) {
    let best: { score: number; dishes: Dish[]; portions: number[]; nutrients: BuiltDay["nutrients"] } | null = null;
    for (let attempt = 0; attempt < 400; attempt++) {
      const lunch = pick(mains, most); let dinner = pick(mains, most);
      for (let again = 0; dinner.id === lunch.id && again < 5; again++) dinner = pick(mains, most);
      const dishes = [pick(breakfasts, 2), lunch, dinner];
      const portions = dishes.map(() => PORTIONS[Math.floor(random() * PORTIONS.length)]);
      const sum = (key: "calories" | "protein" | "carbs" | "fat") => dishes.reduce((total, dish, index) => total + dish[key] * portions[index], 0);
      const nutrients = { calories: sum("calories"), protein: sum("protein"), carbohydrates: sum("carbs"), fat: sum("fat") };
      const value = score(nutrients, target) + (lunch.id === dinner.id ? 1 : 0);
      if (!best || value < best.score) best = { score: value, dishes, portions, nutrients };
    }
    best!.dishes.forEach(dish => used.set(dish.id, (used.get(dish.id) ?? 0) + 1));
    week[name] = { nutrients: best!.nutrients, meals: best!.dishes.map((dish, index) => ({ ...dish, portions: best!.portions[index] })) };
  }
  return week;
}

const AISLES: [RegExp, string][] = [[/^bakery$/, "bakery"], [/^pantry$/, "pantry"], [/produce|vegetable|fruit/i, "produce"], [/dairy|milk|cheese|egg/i, "dairy"], [/meat|seafood|fish|poultry/i, "meat"], [/frozen/i, "frozen"], [/beverage|drink|coffee|tea/i, "drinks"], [/snack|sweet|nuts/i, "snacks"], [/pasta|rice|baking|spice|canned|oil|condiment|cereal|bakery|bread|jar|ethnic|savory|health/i, "pantry"]];
const tidy = (amount: number) => amount >= 20 ? Math.ceil(amount / 5) * 5 : amount >= 3 ? Math.ceil(amount) : Math.ceil(amount * 4) / 4;
/** One shopping line per ingredient, added up over the meals given. */
export function shoppingList(meals: { portions?: number; ingredients?: Ingredient[] }[]) {
  const lines = new Map<string, { name: string; unit: string; amount: number; category: string }>();
  for (const meal of meals) for (const item of meal.ingredients ?? []) {
    if (/^(water|ice|salt|salt and pepper)$/i.test(item.name)) continue;
    const key = `${item.name.toLowerCase()}|${item.unit.toLowerCase()}`, line = lines.get(key), amount = item.amount * (meal.portions ?? 1);
    if (line) line.amount += amount;
    else lines.set(key, { name: item.name, unit: item.unit, amount, category: AISLES.find(([test]) => test.test(item.aisle ?? ""))?.[1] ?? "other" });
  }
  return [...lines.values()].map(line => ({ name: line.name.charAt(0).toUpperCase() + line.name.slice(1), category: line.category, qty: line.amount > 0 ? `${tidy(line.amount)}${line.unit ? ` ${line.unit}` : ""}` : undefined }));
}
