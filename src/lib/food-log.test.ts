import { describe, expect, it } from "vitest";
import { toDayLog } from "./food-log";

describe("toDayLog", () => {
  it("gives an empty food list when only water was logged", () => {
    expect(toDayLog("2026-12-23", { date: "2026-12-23", water: 1 })).toEqual({ date: "2026-12-23", foods: [], water: 1 });
  });

  it("starts an empty day when nothing is saved", () => {
    expect(toDayLog("2026-12-23")).toEqual({ date: "2026-12-23", foods: [], water: 0 });
  });

  it("keeps saved foods and water", () => {
    const foods = [{ id: "banana" }];
    expect(toDayLog("2026-12-23", { foods, water: 3 })).toEqual({ date: "2026-12-23", foods, water: 3 });
  });
});
