import { auth } from "@/lib/firebase";
import { usingPostgres } from "@/lib/data/firestore";
import { databaseCall } from "@/lib/data/live";
import type { GroceryItem } from "@/lib/grocery";
import { estimate, PRICE_MONTH, PRICE_SOURCE } from "@/lib/sa-prices";

export interface Paid { mine?: number; store?: string; day?: string; typical?: number; people?: number }
export type Book = Record<string, Paid>;
const plain = (text?: string) => (text ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9.]+/g, " ").trim();
/** The same product gets the same key however it was added, so prices noted by different people meet. */
export const priceKey = (item: Pick<GroceryItem, "name" | "brand" | "qty">) => {
  const name = plain(item.name), brand = plain(item.brand);
  return `${brand && !name.startsWith(brand) ? `${brand} ` : ""}${name}|${plain(item.qty).replace(/(\d) (?=[a-z])/g, "$1")}`.slice(0, 160);
};
export async function loadPrices(items: GroceryItem[]): Promise<Book> {
  if (!usingPostgres || !items.length) return {};
  return await databaseCall(auth)("fitx_prices", { p_keys: [...new Set(items.map(priceKey))].slice(0, 300) }) as Book;
}
export async function savePrice(item: GroceryItem, price: number, store = "") {
  if (usingPostgres) await databaseCall(auth)("fitx_price_save", { p_key: priceKey(item), p_price: price, p_store: store.slice(0, 40) });
}
export interface Cost { each: number; from: "you" | "shoppers" | "official"; note: string }
/** Best knowledge first: what you paid, then what other shoppers paid, then the official average. Never a guess. */
export function costOf(item: GroceryItem, book: Book = {}): Cost | null {
  const paid = book[priceKey(item)], mine = item.price ?? paid?.mine;
  if (mine) return { each: Number(mine), from: "you", note: paid?.store ? `Your last price, at ${paid.store}` : "Your price" };
  if (paid?.typical) return { each: Number(paid.typical), from: "shoppers", note: `Typical price from ${paid.people} Kilojoy shoppers` };
  const found = estimate(item.name, item.qty, item.source !== "plan" && item.source !== "recipe");
  return found ? { each: found.price, from: "official", note: `${PRICE_SOURCE} average, ${PRICE_MONTH}: ${found.about}` } : null;
}
export function basket(items: GroceryItem[], book: Book = {}) {
  const lines = items.map(item => ({ item, cost: costOf(item, book) })), sum = (rows: typeof lines) => rows.reduce((total, row) => total + (row.cost?.each ?? 0) * (row.item.count ?? 1), 0);
  return { total: sum(lines), trolley: sum(lines.filter(row => row.item.checked)), unpriced: lines.filter(row => !row.cost).length };
}
