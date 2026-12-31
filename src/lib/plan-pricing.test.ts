import { describe, expect, it } from "vitest";
import { applyPlanLayout, normalizeAccessConfig, planFeatures } from "./feature-access";
import { ownPlans } from "./free-limits";
import { compareFeatures, formatPrice, freeParts, offerDay, offerPercent, parseMonthlyPrice, roadmapLines, yearlyMonths, yearlyPrice, yearOffer } from "./plan-pricing";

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
  it("runs a yearly offer until the end of its last day in South Africa, then goes back by itself", () => {
    const { membership } = normalizeAccessConfig({ membership: { offer: { months: 7, until: "2027-01-31" } } }), last = Date.parse("2027-01-31T23:59:59+02:00");
    expect(yearlyMonths(membership, last)).toBe(7); expect(yearlyMonths(membership, last + 1000)).toBe(10); expect(yearOffer(membership, last + 1000)).toBeNull();
    const offer = yearOffer(membership, last)!; expect(offerPercent(offer, membership)).toBe(30); expect(offerDay(offer)).toBe("31 January");
    // One that saves nothing, or that can't be read, is no offer.
    for (const bad of [{ months: 10, until: "2099-01-01" }, { months: 7, until: "soon" }, { months: 0, until: "2099-01-01" }, "yes", null]) expect(yearlyMonths(normalizeAccessConfig({ membership: { offer: bad } }).membership, last)).toBe(10);
  });
  it("with one paid plan, says what Free has part of and never points at a plan nobody can buy", () => {
    const config = applyPlanLayout(normalizeAccessConfig({ features: { community: { mode: "free" } }, membership: { sellPremium: false } })), rows = compareFeatures(config), row = (id: string) => rows.find(item => item.id === id);
    expect(row("plans")).toMatchObject({ free: false, plus: true, part: "4" }); expect(row("ready")!.part).toBe("Easy"); expect(row("history")!.part).toBe("3 months"); expect(row("body")!.part).toBeUndefined();
    expect(row("community")!.free && row("library")!.free).toBe(true); expect(planFeatures(config, "plus")).toEqual(planFeatures(config, "pro"));
    expect(freeParts(config)).toEqual(["4 workout plans", "Easy ready-made workouts", "The last 3 months of your history"]);
    // While nothing is locked, nobody is told they only get part of something.
    expect(freeParts(normalizeAccessConfig({}))).toEqual([]);
    expect(ownPlans([{}, { source: "library" }, { source: "coach" }, {}])).toBe(2);
  });
});
