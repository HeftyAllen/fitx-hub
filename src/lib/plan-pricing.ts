import { FEATURES, planFeatures, type AccessConfig, type FeatureId, type PlanId } from "./feature-access";

export interface Price { symbol: string; amount: number; per: "month" | "year" }

/** Prices are free text in the admin, so anything that isn't a plain "R99 / month" is shown as written. */
export function parseMonthlyPrice(text: string): Price | null {
  const match = text.trim().match(/^([^\d\s]{1,4})\s?(\d[\d\s,]*(?:\.\d{1,2})?)\s*(?:\/|per|a)\s*mo(?:nth)?$/i);
  if (!match) return null;
  const amount = Number(match[2].replace(/[\s,]/g, ""));
  return Number.isFinite(amount) && amount > 0 ? { symbol: match[1], amount, per: "month" } : null;
}

/** A year costs ten months unless an administrator chose otherwise. */
export function yearlyPrice(monthly: Price, months = 10): Price {
  return { ...monthly, amount: Math.round(monthly.amount * months * 100) / 100, per: "year" };
}

export const formatPrice = ({ symbol, amount }: Price) => `${symbol}${amount.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2 })}`;

/** Lines such as "Everything planned for Pro" repeat the plan below, which the table already shows. */
export const roadmapLines = (text: string) =>
  text.split("\n").map(line => line.trim()).filter(line => line && !/^everything\b/i.test(line));

/** Fuller wording for the plan cards, used unless an admin has renamed the feature. */
const CARD_COPY: Record<FeatureId, string> = {
  running: "Track runs, walks and rides with a map and a voice coach",
  training: "Workout plans and set logging", nutrition: "Food diary, calories and macros", progress: "Weight, measurements and photos",
  calendar: "Training calendar", rewards: "Badges and rewards", recipes: "Recipes with full macros", mealPlanner: "Weekly meal planner",
  grocery: "Grocery list", barcode: "Barcode scanner", records: "Personal records and challenges",
  library: "Workout and meal plans from every coach", community: "Coach groups, live classes and chat",
};
export interface CompareRow { label: string; summary: string; detail?: string; free: boolean; plus: boolean; pro: boolean }

/** Follows the published access settings, so gating a feature in the admin updates the public table too. */
export function compareFeatures(config: AccessConfig): CompareRow[] {
  const has = (plan: PlanId) => new Set<string>(planFeatures(config, plan).map(feature => feature.id));
  const free = has("free"), plus = has("plus"), pro = has("pro");
  return FEATURES.filter(({ id }) => pro.has(id)).map(({ id, label, description }) => ({
    label: config.features[id].label || label, summary: config.features[id].label || CARD_COPY[id], detail: description, free: free.has(id), plus: plus.has(id), pro: pro.has(id),
  }));
}
