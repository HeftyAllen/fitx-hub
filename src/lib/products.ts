import { deleteField, doc, getDoc, setDoc } from "@/lib/data/firestore";
import { db } from "@/lib/firebase";
import { lookupBarcode, type FsServing } from "@/lib/fatsecret";

/** A packaged product, wherever it was found. Servings are ready for the diary; a product can be known without them. */
export interface Product { code: string; name: string; brand?: string; size?: string; image?: string; servings: FsServing[]; from: "openfoodfacts" | "fatsecret" | "mine"; unsure?: boolean }

/** Barcodes end in a digit worked out from the others, so a misread or mistyped one can be caught before searching. */
export function validBarcode(code: string) {
  if (!/^(\d{8}|\d{12,14})$/.test(code)) return false;
  const digits = [...code].map(Number), check = digits.pop()!;
  return (10 - digits.reverse().reduce((sum, digit, index) => sum + digit * (index % 2 ? 1 : 3), 0) % 10) % 10 === check;
}
const number = (value: unknown) => { const n = Number(value); return Number.isFinite(n) && n >= 0 ? n : undefined; };
const round = (value: number) => Math.round(value * 10) / 10;

/** Turns the label's "per 100 g" figures into servings people recognise. */
export function openFoodFactsProduct(code: string, raw: any): Product | null {
  const name = String(raw?.product_name_en || raw?.product_name || "").trim();
  if (!name) return null;
  const n = raw.nutriments ?? {}, unit = /ml|cl|l$/i.test(String(raw.product_quantity_unit || raw.quantity || "").trim()) ? "ml" : "g";
  const per = { calories: number(n["energy-kcal_100g"]) ?? (number(n["energy_100g"]) !== undefined ? number(n["energy_100g"])! / 4.184 : undefined), protein: number(n.proteins_100g), carbohydrate: number(n.carbohydrates_100g), fat: number(n.fat_100g) };
  const servings: FsServing[] = [];
  if (per.calories !== undefined && per.calories <= 950) {
    const serving = (id: string, description: string, amount: number) => ({ serving_id: id, serving_description: description, metric_serving_amount: String(amount), metric_serving_unit: unit,
      calories: Math.round(per.calories! * amount / 100), protein: round((per.protein ?? 0) * amount / 100), carbohydrate: round((per.carbohydrate ?? 0) * amount / 100), fat: round((per.fat ?? 0) * amount / 100) });
    const one = number(raw.serving_quantity), pack = number(raw.product_quantity);
    if (one && one <= 1000) servings.push(serving("serving", `1 serving (${round(one)} ${unit})`, one));
    servings.push(serving("100", `100 ${unit}`, 100));
    if (pack && pack <= 3000 && pack !== 100) servings.push(serving("pack", `Whole pack (${round(pack)} ${unit})`, pack));
  }
  const brand = String(raw.brands || "").split(",")[0].trim();
  return { code, name: name.slice(0, 120), servings, from: "openfoodfacts", ...(brand ? { brand: brand.slice(0, 60) } : {}), ...(raw.quantity ? { size: String(raw.quantity).slice(0, 30) } : {}), ...(/^https:\/\//.test(raw.image_front_small_url || "") ? { image: raw.image_front_small_url } : {}) };
}
async function fromOpenFoodFacts(code: string) {
  const fields = "product_name,product_name_en,brands,quantity,product_quantity,product_quantity_unit,serving_quantity,nutriments,image_front_small_url";
  const response = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=${fields}`, { signal: AbortSignal.timeout(8000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("unavailable");
  const data = await response.json();
  return data?.status === 1 || data?.product ? openFoodFactsProduct(code, data.product) : null;
}
const mine = (uid: string, code: string) => doc(db, "users", uid, "myProducts", code);
export async function saveMyProduct(uid: string, product: Product) {
  await setDoc(mine(uid, product.code), { name: product.name, brand: product.brand ?? deleteField(), size: product.size ?? deleteField(), servings: product.servings }, { merge: true });
}

/**
 * What a barcode belongs to: first what this person taught the app, then Open Food Facts, which knows South African
 * packs, then FatSecret. Throws only when nobody could be asked, so "not found" always means not found.
 */
export async function findProduct(uid: string, code: string, ask = { openFoodFacts: fromOpenFoodFacts, fatSecret: lookupBarcode }): Promise<Product | null> {
  const saved = await getDoc(mine(uid, code)).then(snap => snap.data()).catch(() => undefined);
  if (saved?.name) return { code, name: saved.name, servings: Array.isArray(saved.servings) ? saved.servings : [], from: "mine", ...(saved.brand ? { brand: saved.brand } : {}), ...(saved.size ? { size: saved.size } : {}) };
  let failed = 0, known: Product | null = null;
  try { known = await ask.openFoodFacts(code); } catch { failed++; }
  if (known?.servings.length) return known;
  try {
    const other = await ask.fatSecret(code);
    // Without a match from Open Food Facts, a South African code (600 or 601) is often the wrong American product here.
    if (other) return known ? { ...known, servings: other.servings } : { code, name: other.food_name, servings: other.servings, from: "fatsecret", ...(other.brand_name ? { brand: other.brand_name } : {}), ...(/^60[01]/.test(code) ? { unsure: true } : {}) };
  } catch { failed++; }
  if (failed === 2) throw new Error("Product search is not answering right now. Check your connection and try again.");
  return known;
}
