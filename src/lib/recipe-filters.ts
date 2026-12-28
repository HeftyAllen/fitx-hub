export interface RecipeFilters { query: string; diet: string; type: string; cuisine: string; maxReadyTime: number; maxCalories: number; minProtein: number; maxCost: number; avoid: string }
export const NO_FILTERS: RecipeFilters = { query: "", diet: "", type: "", cuisine: "", maxReadyTime: 0, maxCalories: 0, minProtein: 0, maxCost: 0, avoid: "" };
export const QUICK_IDEAS: { id: string; label: string; filters: Partial<RecipeFilters> }[] = [
  { id: "protein", label: "High protein", filters: { minProtein: 30 } }, { id: "quick", label: "Under 30 minutes", filters: { maxReadyTime: 30 } }, { id: "budget", label: "R20 a serving or less", filters: { maxCost: 20 } }, { id: "breakfast", label: "Breakfast", filters: { type: "breakfast" } },
  { id: "light", label: "Under 400 kcal", filters: { maxCalories: 400 } }, { id: "veg", label: "Vegetarian", filters: { diet: "vegetarian" } }, { id: "snack", label: "Snacks", filters: { type: "snack" } },
];
const words = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** What is narrowing the results, in words, so each one can be seen and removed. */
export function activeFilters(filters: RecipeFilters): { key: keyof RecipeFilters; label: string }[] {
  return ([["diet", filters.diet === "ketogenic" ? "Keto" : words(filters.diet)], ["type", filters.type === "main course" ? "Lunch or dinner" : words(filters.type)], ["cuisine", filters.cuisine.replace(/\b[a-z]/g, letter => letter.toUpperCase())], ["maxReadyTime", `Under ${filters.maxReadyTime} minutes`], ["maxCalories", `Under ${filters.maxCalories} kcal`], ["minProtein", `${filters.minProtein} g protein or more`], ["maxCost", `R${filters.maxCost} a serving or less`], ["avoid", `Without ${filters.avoid.trim()}`]] as const)
    .filter(([key]) => !!filters[key]).map(([key, label]) => ({ key, label }));
}
