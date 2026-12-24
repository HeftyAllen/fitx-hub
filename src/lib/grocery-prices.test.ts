import { describe, expect, it } from "vitest";
import { about, estimate, findStaple, rand, readSize } from "./sa-prices";
import { findProducts, readEntry, SHOP_PRODUCTS } from "./sa-products";
const cost = (name: string, size?: string) => { const found = estimate(name, size); return found && Math.round(found.price * 100) / 100; };

describe("price estimates", () => {
  it("uses the official pack price and buys whole packs", () => {
    expect(cost("Clover Fresh Full Cream Milk", "2 L")).toBe(35.01); expect(cost("Tastic Parboiled Long Grain Rice", "2 kg")).toBe(39.96); expect(cost("Albany Superior White Bread", "700 g")).toBe(19.7);
    expect(cost("Oats", "120 g")).toBe(35.25); expect(cost("Eggs", "18")).toBe(60.41); expect(cost("Eggs", "7")).toBe(45.3); expect(cost("Rolled oats", "3 Tbsps")).toBe(35.25);
  });
  it("prices loose food by weight", () => { expect(cost("Chicken breasts", "1 kg")).toBe(87.43); expect(cost("Beef mince", "500 g")).toBe(63.52); expect(cost("Bananas", "4")).toBe(12.8); expect(cost("Avocados", "4")).toBe(54.88); });
  it("scales a brand's own pack size", () => { const pack = (name: string, size: string) => { const found = estimate(name, size, true); return found && Math.round(found.price); };
    expect([pack("Lancewood Gouda Cheese", "400 g"), pack("Lancewood Cheddar Cheese", "400 g"), pack("Inkomazi Maas", "2 L"), pack("Weet-Bix Cereal", "900 g"), pack("Chicken Spice", "200 ml")]).toEqual([84, 80, 36, 92, null]); });
  it("knows what is being bought", () => {
    const what = (name: string) => findStaple(name)?.name;
    expect([what("Pilchards in Tomato Sauce"), what("Creamy Cheddar Chips"), what("Long Life Full Cream Milk"), what("Buttermilk Rusks"), what("Baked Beans in Tomato Sauce"), what("boneless, skinless chicken breasts")]).toEqual(["Tinned pilchards", "Chips", "Long life milk", "Rusks", "Tinned beans", undefined]); });
  it("says nothing rather than guess at something else", () => {
    for (const name of ["Coconut milk", "Almond flour", "Rice cakes", "Tomato paste", "Protein bar", "Dog food", "Quinoa", "Sun-dried tomatoes", "Chopped tomatoes", "Chocolate malt drink", "Fresh basil", "Almonds"]) expect([name, findStaple(name)?.name]).toEqual([name, undefined]);
    expect(findStaple("Sweet potatoes")?.name).toBe("Sweet potatoes"); expect(findStaple("Peanut butter")?.name).toBe("Peanut butter"); expect(findStaple("Tomato sauce")?.name).toBe("Tomato sauce");
  });
  it("reads sizes and writes rand", () => {
    expect(readSize("2 x 400 g")).toEqual({ amount: 800, unit: "g" }); expect(readSize("1,5 kg")).toEqual({ amount: 1500, unit: "g" }); expect(readSize("1 dozen")).toEqual({ amount: 12, unit: "each" }); expect(readSize("2 cups")).toBeNull(); expect(readSize()).toBeNull();
    expect(rand(1234.5)).toBe("R1 234.50"); expect(about(842.4)).toBe("about R842");
  });
});
describe("adding by typing", () => {
  it("finds South African products from a few letters", () => {
    expect(findProducts("clo mil")[0]).toMatchObject({ brand: "Clover" }); expect(findProducts("black cat")[0].name).toContain("Peanut Butter"); expect(findProducts("mrs balls").map(item => item.brand)).toContain("Mrs H.S. Ball's");
    expect(findProducts("banana")[0]).toMatchObject({ name: "Bananas", category: "produce" }); expect(findProducts("zzz")).toEqual([]); expect(SHOP_PRODUCTS.length).toBeGreaterThan(200); expect(SHOP_PRODUCTS.every(item => item.name && item.size && item.category)).toBe(true);
  });
  it("understands amounts", () => {
    expect(readEntry("2 milk")).toEqual({ name: "Milk", count: 2 }); expect(readEntry("500g mince")).toEqual({ name: "Mince", count: 1, size: "500 g" }); expect(readEntry("3x 1.5l coke")).toEqual({ name: "Coke", count: 3, size: "1.5 L" }); expect(readEntry("eggs")).toEqual({ name: "Eggs", count: 1 });
  });
});
