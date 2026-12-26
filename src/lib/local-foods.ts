import rows from "./local-foods.json";
import type { FsFood, FsSearchHit, FsServing } from "./fatsecret";
import { findMatches, index } from "./match";

/**
 * Everyday foods and South African dishes, kept in the app: instant, free and there without a signal. The food service mostly
 * knows American foods. Values are the US government's lab measurements (USDA, public domain); dishes are worked out from a
 * typical home recipe. Change them in scripts/foods/foods.txt.
 */
type Row = [name: string, also: string, per100: number[], sizes: [label: string, grams: number][], unit: string, kind: string, top?: 1];
export interface LocalFood { id: string; name: string; per100: number[]; sizes: [string, number][]; unit: "g" | "ml"; kind: "" | "recipe" | "similar" }
const MARK = "za-";
export const isLocal = (id: string) => id.startsWith(MARK);
export const LOCAL_FOODS: LocalFood[] = (rows as Row[]).map(([name, , per100, sizes, unit, kind]) => ({ id: MARK + name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), name, per100, sizes, unit: unit as "g" | "ml", kind: kind as LocalFood["kind"] }));
const byId = new Map(LOCAL_FOODS.map(food => [food.id, food])), also = new Map((rows as Row[]).map((row, i) => [LOCAL_FOODS[i].id, row[1]])), usual = new Set(LOCAL_FOODS.filter((_, i) => (rows as Row[])[i][6]).map(food => food.id));
/** What people usually mean comes first, so "milk" is milk and not milk tart. */
const order = (food: LocalFood) => usual.has(food.id) ? -5 : 0;
const NAMES = index(LOCAL_FOODS, food => food.name, order), EVERYTHING = index(LOCAL_FOODS, food => `${food.name} ${also.get(food.id)}`, order);

/** Foods whose own name fits come first, then those known by another name: "mieliepap", "fatcake", "black label". */
export function findLocalFoods(typed: string, limit = 6): FsSearchHit[] {
  if (typed.trim().length < 2) return [];
  const own = findMatches(typed, NAMES, limit).filter(food => fits(typed, food.name));
  const list = [...new Set([...own, ...findMatches(typed, EVERYTHING, limit, 0)])].slice(0, limit);
  return list.map(food => { const [label, amount] = food.sizes[0], [calories, protein, carbs, fat] = food.per100.map((value, i) => { const n = value * amount / 100; return i ? Math.round(n * 10) / 10 : Math.round(n); });
    return { food_id: food.id, food_name: food.name, food_type: "Generic", food_description: `Per ${label}${/\d (g|ml)\)/.test(label) ? "" : ` (${amount} ${food.unit})`} - Calories: ${calories}kcal | Fat: ${fat}g | Carbs: ${carbs}g | Protein: ${protein}g` }; });
}
const words = (text: string) => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const fits = (typed: string, name: string) => { const own = words(name); return words(typed).every(part => own.some(word => word.startsWith(part))); };

export function localFood(id: string): FsFood | null {
  const food = byId.get(id); if (!food) return null;
  const serving = (description: string, amount: number): FsServing => { const [calories, protein, carbohydrate, fat, fiber] = food.per100.map(value => value * amount / 100);
    return { serving_id: description.replace(/[^a-z0-9]+/gi, "-"), serving_description: description, metric_serving_amount: String(amount), metric_serving_unit: food.unit, calories, protein, carbohydrate, fat, fiber }; };
  return { food_id: food.id, food_name: food.name, food_type: "Generic", servings: [...food.sizes.map(([label, amount]) => serving(label, amount)), serving(`100 ${food.unit}`, 100)],
    ...(food.kind === "recipe" ? { note: "Worked out from a typical home recipe, so yours may differ a little." } : food.kind === "similar" ? { note: "Based on a very similar food. Check the label if you have one." } : {}) };
}
