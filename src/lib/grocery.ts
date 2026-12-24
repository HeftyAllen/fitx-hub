import { db } from "@/lib/firebase";
import {
  collection, doc, addDoc, deleteDoc, getDocs, updateDoc,
  query, orderBy, Timestamp, getDoc, writeBatch, deleteField, onSnapshot,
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
  count?: number;        // how many of them, 1 when missing
  price?: number;        // rand for one, as entered by the member
  barcode?: string;
  source?: "barcode" | "manual" | "recipe" | "plan";
  createdAt?: any;
}

export const GROCERY_CATEGORIES = [
  "produce", "bakery", "dairy", "meat", "frozen", "pantry", "snacks", "drinks", "household", "other",
] as const;
/** In the order people usually walk a shop, with the names on the signs. */
export const AISLES: Record<string, { label: string; emoji: string }> = {
  produce: { label: "Fruit and vegetables", emoji: "🥦" }, bakery: { label: "Bakery", emoji: "🍞" }, dairy: { label: "Dairy and eggs", emoji: "🥛" }, meat: { label: "Meat and chicken", emoji: "🍗" }, frozen: { label: "Frozen", emoji: "🧊" },
  pantry: { label: "Cupboard", emoji: "🥫" }, snacks: { label: "Snacks", emoji: "🥜" }, drinks: { label: "Drinks", emoji: "🧃" }, household: { label: "Household", emoji: "🧼" }, other: { label: "Everything else", emoji: "🛒" },
};

const col = (uid: string) => collection(db, "users", uid, "groceryList");

export async function listGrocery(uid: string): Promise<GroceryItem[]> {
  const snap = await getDocs(query(col(uid), orderBy("createdAt", "desc")));
  return snap.docs.map(d => ({ id: d.id, ...(d.data() as GroceryItem) }));
}

export async function addGrocery(uid: string, item: Omit<GroceryItem, "id" | "createdAt">) {
  await addDoc(col(uid), { ...Object.fromEntries(Object.entries(item).filter(([, value]) => value !== undefined)), createdAt: Timestamp.now() });
}

export async function updateGrocery(uid: string, id: string, change: Partial<Omit<GroceryItem, "id">>) {
  await updateDoc(doc(db, "users", uid, "groceryList", id), Object.fromEntries(Object.entries(change).map(([key, value]) => [key, value === undefined ? deleteField() : value])));
}
export const toggleGrocery = (uid: string, id: string, checked: boolean) => updateGrocery(uid, id, { checked });
/** Keeps every open phone and tab on the same list. */
export function watchGrocery(uid: string, next: (items: GroceryItem[]) => void, failed: () => void) {
  return onSnapshot(query(col(uid), orderBy("createdAt", "desc")), snap => next(snap.docs.map(d => ({ ...(d.data() as GroceryItem), id: d.id }))), failed);
}
const same = (a: Pick<GroceryItem, "name" | "brand" | "qty">, b: Pick<GroceryItem, "name" | "brand" | "qty">) => [a.name, a.brand, a.qty].map(v => (v ?? "").trim().toLowerCase()).join("|") === [b.name, b.brand, b.qty].map(v => (v ?? "").trim().toLowerCase()).join("|");
/** Adding something that is already waiting on the list raises its count instead of listing it twice. */
export async function addOrRaise(uid: string, items: GroceryItem[], item: Omit<GroceryItem, "id" | "createdAt">) {
  const there = items.find(row => !row.checked && row.id && same(row, item));
  if (there) await updateGrocery(uid, there.id!, { count: (there.count ?? 1) + (item.count ?? 1) });
  else await addGrocery(uid, item);
}

export interface Usual { name: string; brand?: string; qty?: string; category?: string; times: number }
const usualRef = (uid: string) => doc(db, "users", uid, "groceryUsual", "items");
export async function listUsual(uid: string): Promise<Usual[]> { return ((await getDoc(usualRef(uid))).data()?.items ?? []) as Usual[]; }
/** What gets bought again and again, most often first. */
export function countBought(usual: Usual[], bought: GroceryItem[]): Usual[] {
  const next = usual.map(item => ({ ...item }));
  for (const item of bought) {
    if (item.source === "plan") continue;
    const known = next.find(row => same(row, item));
    if (known) known.times++;
    else next.push({ name: item.name, times: 1, ...(item.brand ? { brand: item.brand } : {}), ...(item.qty ? { qty: item.qty } : {}), ...(item.category ? { category: item.category } : {}) });
  }
  return next.sort((a, b) => b.times - a.times).slice(0, 40);
}

export async function removeGrocery(uid: string, id: string) {
  await deleteDoc(doc(db, "users", uid, "groceryList", id));
}

export async function clearChecked(uid: string) {
  const [items, usual] = await Promise.all([listGrocery(uid), listUsual(uid).catch(() => [])]), done = items.filter(i => i.checked && i.id);
  const batch = writeBatch(db);
  done.forEach(item => batch.delete(doc(col(uid), item.id!)));
  batch.set(usualRef(uid), { items: countBought(usual, done) });
  await batch.commit();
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
