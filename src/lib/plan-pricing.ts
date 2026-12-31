import { FREE_PLANS } from "./free-limits";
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

type Membership = AccessConfig["membership"];
export interface YearOffer { months: number; until: string; ends: number }
/** The offer runs to the end of its last day in South Africa. Must match yearlyMonths in supabase/functions/paystack/handler.ts, or people are asked for a price they didn't see. */
export function yearOffer({ offer, yearMonths }: Membership, now = Date.now()): YearOffer | null {
  const ends = offer ? Date.parse(`${offer.until}T24:00:00+02:00`) : 0;
  return offer && offer.months < yearMonths && ends > now ? { months: offer.months!, until: offer.until!, ends } : null;
}
/** How many months a year costs today. */
export const yearlyMonths = (membership: Membership, now = Date.now()) => yearOffer(membership, now)?.months ?? membership.yearMonths;
export const offerDay = ({ until }: Pick<YearOffer, "until">) => new Date(`${until}T12:00:00`).toLocaleDateString("en-ZA", { day: "numeric", month: "long" });
export const offerPercent = (offer: YearOffer, { yearMonths }: Membership) => Math.round((1 - offer.months / yearMonths) * 100);

export const formatPrice = ({ symbol, amount }: Price) => `${symbol}${amount.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2 })}`;

/** Lines such as "Everything planned for Pro" repeat the plan below, which the table already shows. */
export const roadmapLines = (text: string) =>
  text.split("\n").map(line => line.trim()).filter(line => line && !/^everything\b/i.test(line));

/** Fuller wording for the plan cards, used unless an admin has renamed the feature. */
const CARD_COPY: Record<FeatureId, string> = {
  running: "Track runs, walks and rides on a map",
  training: "Log every workout, set by set", nutrition: "Food diary, water, calories and macros", progress: "Weight tracking and workout totals",
  plans: "Unlimited workout plans", ready: "Every ready-made workout, all levels", guided: "Guided runs, zero to 5 km and a voice coach",
  body: "Progress photos and measurements", history: "Your full history, back to day one",
  calendar: "Training calendar", rewards: "Badges and rewards", recipes: "Recipes with full macros", mealPlanner: "Weekly meal planner",
  grocery: "Grocery list", barcode: "Barcode scanner", records: "Personal records and challenges",
  library: "Workout and meal plans from coaches", community: "Coach groups, live classes and chat",
};
/** The line under a feature in the public comparison, where the admin's own description wouldn't make sense to a visitor. */
const DETAIL: Partial<Record<FeatureId, string>> = {
  training: "Guided sets, rest timers and an exercise library with pictures", plans: "Build and save your own workouts", ready: "One tap to start, for every part of the body",
  progress: "Your weight on a chart, and what you've lifted in total", history: "Older entries stay saved on every plan, and you can always download them", barcode: "Point your camera at a packet and log it",
  library: "Plans that coaches publish, and everything your own coach shares with you", community: "The community feed, coach groups, classes and shared challenges",
};
/** What someone has of a feature before they pay for all of it: on a plan card, and in the comparison. */
export const FREE_PART: Partial<Record<FeatureId, [card: string, cell: string]>> = {
  plans: [`${FREE_PLANS} workout plans`, String(FREE_PLANS)], ready: ["Easy ready-made workouts", "Easy"], history: ["The last 3 months of your history", "3 months"],
};
export interface CompareRow { id: FeatureId; label: string; summary: string; detail?: string; /** What Free has of it when it doesn't have all of it. */ part?: string; free: boolean; plus: boolean; pro: boolean }

const LIMITS: Partial<Record<FeatureId, FeatureId>> = { plans: "training", ready: "training", history: "progress" };
/** The lines for the parts Free does have. */
export const freeParts = (config: AccessConfig) => compareFeatures(config).filter(row => row.part).map(row => FREE_PART[row.id]![0]);

/** Follows the published access settings, so gating a feature in the admin updates the public table too. */
export function compareFeatures(config: AccessConfig): CompareRow[] {
  const has = (plan: PlanId) => new Set<string>(planFeatures(config, plan).map(feature => feature.id));
  const free = has("free"), plus = has("plus"), pro = has("pro");
  return FEATURES.filter(({ id }) => pro.has(id)).map(({ id, label, description }) => ({
    id, ...(FREE_PART[id] && !free.has(id) && free.has(LIMITS[id]!) ? { part: FREE_PART[id]![1] } : {}),
    label: config.features[id].label || label, summary: config.features[id].label || CARD_COPY[id], detail: DETAIL[id] ?? description, free: free.has(id), plus: plus.has(id), pro: pro.has(id),
  }));
}
