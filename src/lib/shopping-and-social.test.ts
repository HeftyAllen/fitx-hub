import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/firebase", () => ({ auth: {}, db: {}, storage: {} }));
import { countBought, type GroceryItem } from "./grocery";
import { basket, costOf, priceKey } from "./grocery-costs";
import { activeFilters, NO_FILTERS, recipeQuery } from "./recipe-filters";
import { ago, postStats } from "./social";

const item = (change: Partial<GroceryItem>) => ({ id: "1", name: "Full cream milk", qty: "2 L", checked: false, ...change }) as GroceryItem;

describe("what a basket costs", () => {
  it("trusts your own price, then other shoppers, then the official average", () => {
    const milk = item({}), key = priceKey(milk), official = costOf(milk)!;
    expect(official.from).toBe("official");
    expect(costOf(milk, { [key]: { typical: 31, people: 4 } })).toMatchObject({ each: 31, from: "shoppers" });
    expect(costOf(milk, { [key]: { typical: 31, people: 4, mine: 29.5, store: "Spar" } })).toMatchObject({ each: 29.5, from: "you", note: "Your last price, at Spar" });
  });
  it("counts amounts, keeps the trolley apart and says what has no price", () => {
    const items = [item({ price: 30, count: 2 }), item({ id: "2", name: "Rusks", price: 45, checked: true }), item({ id: "3", name: "Mystery thing", qty: "" })];
    expect(basket(items)).toEqual({ total: 105, trolley: 45, unpriced: 1 });
  });
  it("meets on one key however the product was written", () => {
    expect(priceKey(item({ brand: "Clover", qty: "2 L" }))).toBe(priceKey(item({ name: "CLOVER Full-cream milk", brand: "Clover", qty: "2L" })));
  });
});
describe("buy again", () => {
  it("counts repeats and leaves out what a meal plan added", () => {
    const usual = countBought([{ name: "Rusks", times: 2 }], [item({ name: "Rusks", qty: undefined }), item({ name: "Eggs", qty: undefined }), item({ name: "Basil", source: "plan" })]);
    expect(usual.map(row => [row.name, row.times])).toEqual([["Rusks", 3], ["Eggs", 1]]);
  });
});
describe("recipe filters", () => {
  it("only sends and shows what is set", () => {
    const filters = { ...NO_FILTERS, query: "chicken", maxReadyTime: 30 };
    expect(recipeQuery(filters, 12)).toEqual({ query: "chicken", options: { maxReadyTime: 30, number: 12 } });
    expect(activeFilters(filters)).toEqual([{ key: "maxReadyTime", label: "Under 30 minutes" }]);
  });
});
describe("community posts", () => {
  it("shows only the numbers a post has", () => {
    expect(postStats("workout", { minutes: 65, sets: 12, volumeKg: 4210 })).toEqual([["Time", "1 h 5 min"], ["Sets", "12"], ["Lifted", "4 210 kg"]]);
    expect(postStats("record", { weightKg: 82.5, reps: 5 })).toEqual([["Weight", "82.5 kg"], ["Reps", "5"]]);
    expect(postStats("post", { minutes: 5 })).toEqual([]);
  });
  it("words how long ago", () => {
    const now = Date.parse("2026-12-24T12:00:00Z"), before = (minutes: number) => ago(new Date(now - minutes * 60000).toISOString(), now);
    expect([before(0), before(59), before(60), before(1440)]).toEqual(["just now", "59 min", "1 h", "1 d"]);
  });
});
