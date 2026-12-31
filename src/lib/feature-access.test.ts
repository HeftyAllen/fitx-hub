import { describe, expect, it } from "vitest";
import { FEATURES, advertisedAccess, allAvailableFeaturesFree, applyPlanLayout, currentPlan, featureForPath, membershipInterestPlan, normalizeAccessConfig, normalizeMemberAccess, planFeatures, resolveFeatureAccess, trialDaysLeft, type FeatureId, type MemberAccess, type PlanId } from "./feature-access";
import { decodeFirestoreFields, serverFeatureAllowed } from "../../supabase/functions/_shared/member-access";
describe("feature access", () => {
  const free = normalizeMemberAccess({});
  it("keeps every existing section available when no feature settings have been published", () => {
    for (const feature of FEATURES.filter(feature => feature.id !== "community")) expect(resolveFeatureAccess(feature.id, normalizeAccessConfig({}), free).state).toBe("allowed");
    expect(resolveFeatureAccess("community", normalizeAccessConfig({}), free).state).toBe("disabled");
    expect(featureForPath("/community")).toBe("community");
    expect(featureForPath("/grocery-list")).toBe("grocery");
    expect(featureForPath("/grocery")).toBe("grocery");
    for (const path of ["/nutrition/", "/NUTRITION", "/n%75trition", "/nutrition///"]) expect(featureForPath(path)).toBe("nutrition");
  });
  it("disabling Nutrition disables all its tools, including for Pro memberships", () => {
    const config = normalizeAccessConfig({ features: { nutrition: { mode: "disabled" } } });
    for (const feature of ["nutrition", "recipes", "mealPlanner", "barcode", "grocery"] as const) expect(resolveFeatureAccess(feature, config, normalizeMemberAccess({ plan: "pro", features: [feature] })).state).toBe("disabled");
    expect(resolveFeatureAccess("training", config, free).state).toBe("allowed");
  });
  it("requires the minimum plan and rejects forged profile values", () => {
    const config = normalizeAccessConfig({ features: { progress: { mode: "premium", requiredPlan: "pro" } } });
    expect(resolveFeatureAccess("progress", config, normalizeMemberAccess({ plan: "plus" })).state).toBe("premium");
    expect(resolveFeatureAccess("progress", config, normalizeMemberAccess({ plan: "pro" })).state).toBe("allowed");
    expect(resolveFeatureAccess("progress", config, normalizeMemberAccess({ membership: "pro", role: "admin", plan: "admin" })).state).toBe("premium");
  });
  it("extra grants need to satisfy a paid parent as well as the child", () => {
    const config = normalizeAccessConfig({ features: { nutrition: { mode: "premium" }, recipes: { mode: "premium", requiredPlan: "pro" } } });
    expect(resolveFeatureAccess("recipes", config, normalizeMemberAccess({ features: ["recipes"] })).state).toBe("premium");
    expect(resolveFeatureAccess("recipes", config, normalizeMemberAccess({ features: ["nutrition", "recipes"] })).state).toBe("allowed");
    expect(resolveFeatureAccess("recipes", config, normalizeMemberAccess({ plan: "plus" })).state).toBe("premium");
  });
  it("expires grants at the exact deadline and fails closed for invalid policies or expiry", () => {
    const config = normalizeAccessConfig({ features: { nutrition: { mode: "premium" }, records: { mode: "typo" } } });
    const member = normalizeMemberAccess({ plan: "pro", features: ["nutrition"], expiresAt: { seconds: 20 } });
    expect(resolveFeatureAccess("nutrition", config, member, 19999).state).toBe("allowed");
    expect(resolveFeatureAccess("nutrition", config, member, 20000).state).toBe("premium");
    expect(resolveFeatureAccess("records", config, member).state).toBe("disabled");
    expect(resolveFeatureAccess("nutrition", config, normalizeMemberAccess({ plan: "pro", expiresAt: "invalid" })).state).toBe("premium");
  });
  it("rejects unsafe checkout URLs while preserving published access policies", () => {
    const config = normalizeAccessConfig({ membership: { upgradeUrl: "javascript:alert(1)" }, features: { barcode: { mode: "premium" } } });
    expect(config.membership.upgradeUrl).toBe("");
    expect(config.features.barcode.mode).toBe("premium");
  });
  it("keeps future plans separate from actual access and respects parent restrictions in plan listings", () => {
    const preview = normalizeAccessConfig({ membership: { plusPrice: "", proPrice: "R199 / month", showFuturePlans: false }, features: { nutrition: { mode: "disabled" }, recipes: { mode: "premium" } } });
    expect(allAvailableFeaturesFree(preview)).toBe(true);
    expect(preview.membership.plusPrice).toBe("R99 / month");
    expect(preview.membership.proPrice).toBe("R199 / month");
    expect(planFeatures(preview, "pro").map(feature => feature.id)).not.toContain("recipes");
    const paid = normalizeAccessConfig({ features: { nutrition: { mode: "premium", requiredPlan: "pro" } } });
    expect(allAvailableFeaturesFree(paid)).toBe(false);
    expect(planFeatures(paid, "plus").map(feature => feature.id)).not.toContain("mealPlanner");
    expect(planFeatures(paid, "pro").map(feature => feature.id)).toContain("mealPlanner");
    expect(membershipInterestPlan({ plan: "admin" })).toBe(null);
    expect(normalizeMemberAccess({ membershipInterest: { plan: "pro" } }).plan).toBe("free");
  });
});
describe("plan split and trial", () => {
  const day = 86_400_000, start = Date.UTC(2026, 11, 1);
  const config = applyPlanLayout(normalizeAccessConfig({ features: { community: { mode: "free" }, recipes: { mode: "free", label: "Kitchen" }, rewards: { mode: "disabled" } } }));
  const trial = normalizeMemberAccess({ plan: "free", trialStartedAt: new Date(start) });
  const state = (id: FeatureId, member: MemberAccess, now: number) => resolveFeatureAccess(id, config, member, now).state;
  it("splits features between the plans and respects what an admin turned off or renamed", () => {
    const ids = (plan: PlanId) => planFeatures(config, plan).map(feature => feature.id);
    expect(ids("free")).toEqual(["training", "running", "nutrition", "progress", "calendar"]);
    expect(ids("plus")).toEqual(expect.arrayContaining(["plans", "ready", "guided", "body", "history"]));
    expect(ids("plus")).toEqual(expect.arrayContaining(["recipes", "mealPlanner", "barcode", "grocery", "records"]));
    expect(ids("plus")).not.toContain("library");
    expect(ids("pro")).toEqual(expect.arrayContaining(["library", "community"]));
    expect(ids("pro")).not.toContain("rewards");
    expect(config.features.recipes.label).toBe("Kitchen");
  });
  it("unlocks everything for 14 days, then goes back to Free", () => {
    expect(state("library", trial, start + 1)).toBe("allowed");
    expect(state("library", trial, start + 14 * day - 1)).toBe("allowed");
    expect(state("library", trial, start + 14 * day)).toBe("premium");
    expect(state("training", trial, start + 14 * day)).toBe("allowed");
    expect(state("rewards", trial, start + 1)).toBe("disabled");
    expect(currentPlan(trial, start + 14 * day)).toBe("free");
    expect(trialDaysLeft(trial, start)).toBe(14);
    expect(trialDaysLeft(trial, start + 13.5 * day)).toBe(1);
  });
  it("falls back to a paid plan after the trial and ignores an invalid start", () => {
    expect(currentPlan({ ...trial, plan: "plus" }, start + 15 * day)).toBe("plus");
    expect(currentPlan(normalizeMemberAccess({ trialStartedAt: "2999-01-01" }))).toBe("free");
  });
  it("advertises the planned split only while everything is free", () => {
    expect(advertisedAccess(normalizeAccessConfig({})).features.library.mode).toBe("premium");
    const published = normalizeAccessConfig({ features: { calendar: { mode: "premium" } } });
    expect(advertisedAccess(published)).toBe(published);
  });
  it("gives the food search server the same trial", () => {
    const gated = { features: { barcode: { mode: "premium", requiredPlan: "pro" } } };
    const member = { plan: "free", expiresAt: null, trialStartedAt: new Date(start).toISOString() };
    expect(serverFeatureAllowed("barcode", gated, member, start + 13 * day)).toBe(true);
    expect(serverFeatureAllowed("barcode", gated, member, start + 14 * day)).toBe(false);
  });
});
describe("plan names and prices", () => {
  const first = { plusName: "Plus", plusPrice: "R79 / month", proName: "Pro", proPrice: "R149 / month", proRoadmap: "Everything planned for Plus\nReports", paywallTitle: "Mine" };
  it("moves untouched first-release plans to the current names and prices", () => {
    expect(normalizeAccessConfig({ membership: first }).membership).toMatchObject({ plusName: "Pro", plusPrice: "R99 / month", proName: "Premium", proPrice: "R199 / month", proRoadmap: "Everything planned for Pro\nReports", paywallTitle: "Mine" });
  });
  it("keeps plans an admin has changed", () => {
    expect(normalizeAccessConfig({ membership: { ...first, plusPrice: "R89 / month" } }).membership).toMatchObject({ plusName: "Plus", plusPrice: "R89 / month", proName: "Pro", proPrice: "R149 / month" });
  });
});
describe("server food access", () => {
  it("decodes nested Firestore policy maps, membership arrays and timestamp fields", () => {
    expect(decodeFirestoreFields({ plan: { stringValue: "plus" }, features: { arrayValue: { values: [{ stringValue: "barcode" }] } }, expiresAt: { timestampValue: "2026-10-10T00:00:00Z" }, featuresMap: { mapValue: { fields: { nutrition: { mapValue: { fields: { mode: { stringValue: "premium" } } } } } } } })).toEqual({ plan: "plus", features: ["barcode"], expiresAt: "2026-10-10T00:00:00Z", featuresMap: { nutrition: { mode: "premium" } } });
  });
  it("checks the trusted plan, expiry and Nutrition parent before serving barcode results", () => {
    const config = { features: { nutrition: { mode: "premium" }, barcode: { mode: "premium", requiredPlan: "pro" } } };
    expect(serverFeatureAllowed("barcode", config, { plan: "plus" })).toBe(false);
    expect(serverFeatureAllowed("barcode", config, { plan: "plus", features: ["barcode"] })).toBe(true);
    expect(serverFeatureAllowed("barcode", config, { plan: "pro", expiresAt: "2020-01-01" })).toBe(false);
    expect(serverFeatureAllowed("barcode", { features: { nutrition: { mode: "disabled" } } }, { plan: "pro" })).toBe(false);
    expect(serverFeatureAllowed("nutrition", null, null)).toBe(true);
    expect(serverFeatureAllowed("nutrition", { features: { nutrition: { mode: "" } } }, { plan: "pro" })).toBe(false);
    expect(serverFeatureAllowed("nutrition", { features: { nutrition: { mode: "premium", requiredPlan: "" } } }, { plan: "pro", features: ["nutrition"] })).toBe(false);
  });
});
