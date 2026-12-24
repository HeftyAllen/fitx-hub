import { format } from "date-fns";
import { doc, getDoc, setDoc } from "@/lib/data/firestore";
import { db } from "@/lib/firebase";
import { logActivity } from "@/lib/activity";
import { toDayLog } from "@/lib/food-log";
import { getRecipeById, pushRecentFood } from "@/lib/spoonacular";
import { toast } from "sonner";

export interface LoggedFood { id: string; name: string; meal: string; calories: number; protein: number; carbs: number; fat: number; amount?: number; unit?: string; image?: string }
export const MEAL_CHOICES = [{ id: "breakfast", label: "Breakfast" }, { id: "lunch", label: "Lunch" }, { id: "dinner", label: "Dinner" }, { id: "snacks", label: "Snacks" }] as const;
/** The meal someone is most likely logging right now. */
export const mealNow = (hour = new Date().getHours()) => hour < 11 ? "breakfast" : hour < 15 ? "lunch" : hour < 17 ? "snacks" : hour < 22 ? "dinner" : "snacks";

/** Adds a food to today's diary from anywhere in the app. Throws when it could not be saved. */
export async function addToToday(uid: string, food: LoggedFood, failedLater: () => void) {
  const date = format(new Date(), "yyyy-MM-dd"), ref = doc(db, "users", uid, "foodLogs", date);
  const day = toDayLog<LoggedFood>(date, (await getDoc(ref)).data());
  const write = setDoc(ref, { ...day, foods: [...day.foods, food] }, { merge: true });
  // Offline writes are queued locally and only settle after reconnecting, so don't wait for them.
  if (navigator.onLine) await write; else write.catch(failedLater);
  pushRecentFood(uid, food);
  void logActivity("meal.log");
}

/** Logs a recipe or planned meal for today and tells the member how it went. */
export async function logRecipe(uid: string, recipe: any, meal: string): Promise<boolean> {
  // Meals from the weekly plan already know their nutrition and how many servings to eat.
  const portions = Number(recipe.portions) || 1;
  let nutrients: { name: string; amount: number }[] | undefined = recipe.nutrition?.nutrients;
  if (!nutrients?.length && recipe.calories > 0) nutrients = [["Calories", recipe.calories], ["Protein", recipe.protein], ["Carbohydrates", recipe.carbs], ["Fat", recipe.fat]].map(([name, amount]) => ({ name, amount }));
  if (!nutrients?.length) {
    // Without nutrition the meal would log as 0 kcal.
    try { nutrients = (await getRecipeById(recipe.id))?.nutrition?.nutrients; } catch { /* handled below */ }
    if (!nutrients?.length) { toast.error(`Nutrition for "${recipe.title}" could not load, so it was not logged. Please try again.`); return false; }
  }
  const total = (name: string) => Math.round((nutrients!.find(item => item.name === name)?.amount || 0) * portions);
  try {
    await addToToday(uid, { id: `recipe_${recipe.id}_${Date.now()}`, name: recipe.title, meal, ...(recipe.image ? { image: recipe.image } : {}), calories: total("Calories"), protein: total("Protein"), carbs: total("Carbohydrates"), fat: total("Fat") },
      () => toast.error(`${recipe.title} could not sync. Please log it again.`));
    toast.success(`"${recipe.title}" logged to ${MEAL_CHOICES.find(choice => choice.id === meal)?.label.toLowerCase() ?? meal}`);
    return true;
  } catch { toast.error(`${recipe.title} could not be logged. Please try again.`); return false; }
}
