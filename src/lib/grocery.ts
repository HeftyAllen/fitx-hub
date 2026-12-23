import { db } from "@/lib/firebase";
import {
  collection, doc, addDoc, deleteDoc, getDocs, updateDoc,
  query, orderBy, Timestamp, getDoc, writeBatch,
} from "@/lib/data/firestore";

import { addDays, format, startOfWeek } from "date-fns";
import { mealsForDay, weekKey, type GeneratedDay, type WeekCells } from "@/lib/meal-plan";
import { shoppingList } from "@/lib/meal-builder";

export interface GroceryItem {
  id?: string;
  name: string;
  brand?: string;
  qty?: string;          // freeform "1 box", "500g", "2 cans"
  category?: string;     // produce | dairy | pantry | meat | snacks | drinks | other
  image?: string;
  checked: boolean;
  source?: "barcode" | "manual" | "recipe" | "plan";
  createdAt?: any;
}

export const GROCERY_CATEGORIES = [
  "produce", "dairy", "meat", "pantry", "snacks", "drinks", "frozen", "other",
] as const;

const col = (uid: string) => collection(db, "users", uid, "groceryList");

export async function listGrocery(uid: string): Promise<GroceryItem[]> {
  const snap = await getDocs(query(col(uid), orderBy("createdAt", "desc")));
  return snap.docs.map(d => ({ id: d.id, ...(d.data() as GroceryItem) }));
}

export async function addGrocery(uid: string, item: Omit<GroceryItem, "id" | "createdAt">) {
  await addDoc(col(uid), { ...Object.fromEntries(Object.entries(item).filter(([, value]) => value !== undefined)), createdAt: Timestamp.now() });
}

export async function toggleGrocery(uid: string, id: string, checked: boolean) {
  await updateDoc(doc(db, "users", uid, "groceryList", id), { checked });
}

export async function removeGrocery(uid: string, id: string) {
  await deleteDoc(doc(db, "users", uid, "groceryList", id));
}

export async function clearChecked(uid: string) {
  const items = await listGrocery(uid);
  await Promise.all(items.filter(i => i.checked && i.id).map(i => removeGrocery(uid, i.id!)));
}

/**
 * Puts the ingredients for the rest of this week's planned meals on the list. Doing it again replaces what the plan
 * added before, and never touches things typed by hand or already ticked off.
 */
export async function addPlanToGrocery(uid: string, now = new Date()): Promise<{ added: number; meals: number }> {
  const [saved, week, items] = await Promise.all([
    getDocs(collection(db, "users", uid, "mealPlanEntries")), getDoc(doc(db, "users", uid, "mealPlan", weekKey(now))), listGrocery(uid),
  ]);
  const days = saved.docs.map(item => item.data() as GeneratedDay), cells = (week.data()?.cells || {}) as WeekCells;
  const today = format(now, "yyyy-MM-dd"), monday = startOfWeek(now, { weekStartsOn: 1 });
  const meals = Array.from({ length: 7 }, (_, index) => addDays(monday, index)).filter(date => format(date, "yyyy-MM-dd") >= today)
    .flatMap(date => mealsForDay(date, cells, days)).flatMap(meal => meal.generated?.ingredients?.length ? [meal.generated] : []);
  const kept = items.filter(item => item.source !== "plan" || item.checked), have = new Set(kept.map(item => item.name.trim().toLowerCase()));
  const lines = shoppingList(meals).filter(line => !have.has(line.name.toLowerCase())).slice(0, 200);
  if (!meals.length) return { added: 0, meals: 0 };
  const batch = writeBatch(db);
  items.filter(item => item.source === "plan" && !item.checked && item.id).forEach(item => batch.delete(doc(col(uid), item.id!)));
  lines.forEach(line => batch.set(doc(col(uid)), { name: line.name, category: line.category, checked: false, source: "plan", createdAt: Timestamp.now(), ...(line.qty ? { qty: line.qty } : {}) }));
  await batch.commit();
  return { added: lines.length, meals: meals.length };
}
