import { expect, it, vi } from "vitest";
const saved: Record<string, any> = {};
vi.mock("@/lib/firebase", () => ({ auth: {}, db: {} }));
vi.mock("@/lib/data/firestore", () => ({ doc: (_: unknown, ...parts: string[]) => parts.join("/"), getDoc: async (path: string) => ({ data: () => saved[path] }), setDoc: vi.fn(), deleteField: () => null }));
vi.mock("@/lib/fatsecret", () => ({ lookupBarcode: vi.fn() }));
import { findProduct, openFoodFactsProduct, validBarcode } from "./products";
const oats = { product_name: "Oats", brands: "Jungle,Tiger Brands", quantity: "1 kg", product_quantity: 1000, serving_quantity: 40, nutriments: { "energy-kcal_100g": 375, proteins_100g: 12.5, carbohydrates_100g: 60, fat_100g: 7 } };
const american: any = { food_id: "1", food_name: "Peach Chutney", brand_name: "Stonewall Kitchen", servings: [{ serving_id: "1", serving_description: "1 tbsp", calories: 40, protein: 0, carbohydrate: 10, fat: 0 }] };

it("catches misread barcodes", () => { for (const good of ["6001275000003", "5449000000996", "028400064057", "96385074"]) expect(validBarcode(good)).toBe(true); for (const bad of ["6001275000004", "123", "abc", "6001275000030", ""]) expect(validBarcode(bad)).toBe(false); });
it("turns label figures into servings", () => {
  const product = openFoodFactsProduct("6001275000003", oats)!;
  expect(product).toMatchObject({ name: "Oats", brand: "Jungle", size: "1 kg" }); expect(product.servings.map(item => [item.serving_description, item.calories, item.protein])).toEqual([["1 serving (40 g)", 150, 5], ["100 g", 375, 12.5], ["Whole pack (1000 g)", 3750, 125]]);
  expect(openFoodFactsProduct("1", { product_name: "Rolls" })!.servings).toEqual([]); expect(openFoodFactsProduct("1", { product_name: " " })).toBeNull(); expect(openFoodFactsProduct("1", { product_name: "Odd", nutriments: { "energy-kcal_100g": 9000 } })!.servings).toEqual([]);
});
it("asks the best source first and doubts American matches for South African codes", async () => {
  const off = async () => openFoodFactsProduct("6001275000003", oats), none = async () => null, down = async () => { throw new Error("503"); };
  expect((await findProduct("ann", "6001275000003", { openFoodFacts: off, fatSecret: down }))?.brand).toBe("Jungle");
  expect(await findProduct("ann", "6001092500052", { openFoodFacts: none, fatSecret: async () => american })).toMatchObject({ from: "fatsecret", unsure: true });
  expect((await findProduct("ann", "0028400064057", { openFoodFacts: none, fatSecret: async () => american }))?.unsure).toBeUndefined();
  expect(await findProduct("ann", "6001092500052", { openFoodFacts: none, fatSecret: none })).toBeNull(); expect(await findProduct("ann", "6001092500052", { openFoodFacts: down, fatSecret: none })).toBeNull();
  await expect(findProduct("ann", "6001092500052", { openFoodFacts: down, fatSecret: down })).rejects.toThrow("not answering");
  saved["users/ann/myProducts/6001092500052"] = { name: "My chutney", servings: [] }; expect((await findProduct("ann", "6001092500052", { openFoodFacts: off, fatSecret: none }))?.name).toBe("My chutney");
});
