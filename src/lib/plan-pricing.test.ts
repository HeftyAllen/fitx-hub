import { describe, expect, it } from "vitest";
import { normalizeAccessConfig } from "./feature-access";
import { compareFeatures, formatPrice, parseMonthlyPrice, roadmapLines, yearlyPrice } from "./plan-pricing";

describe("plan pricing", () => {
  it("reads monthly prices and works out the yearly price", () => {
    const price = parseMonthlyPrice("R199 / month")!;
    expect(price).toEqual({ symbol: "R", amount: 199, per: "month" });
    expect(formatPrice(yearlyPrice(price))).toBe("R1,990");
    expect(parseMonthlyPrice("R1,250 per month")?.amount).toBe(1250);
  });
  it("leaves prices it cannot read to be shown as written", () => {
    for (const text of ["Contact us", "R99 / year", "R99", "", "From R99 / month"]) expect(parseMonthlyPrice(text)).toBe(null);
  });
  it("builds the comparison from the published access settings", () => {
    const rows = compareFeatures(normalizeAccessConfig({ features: { recipes: { mode: "premium", requiredPlan: "plus" }, library: { mode: "premium", requiredPlan: "pro" } } }));
    const row = (label: string) => rows.find(item => item.label === label);
    expect(row("Training")).toMatchObject({ free: true, plus: true, pro: true });
    expect(row("Recipes")).toMatchObject({ free: false, plus: true, pro: true });
    expect(row("Coach library")).toMatchObject({ free: false, plus: false, pro: true });
    expect(row("Community")).toBeUndefined();
  });
  it("drops the line that only repeats the plan below", () => {
    expect(roadmapLines("Everything planned for Pro\n\n Deeper reports ")).toEqual(["Deeper reports"]);
  });
});
