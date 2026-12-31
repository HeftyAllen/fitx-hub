import { z } from "zod";
import { safeExternalUrl } from "./site-settings";

export const FEATURES = [
  { id: "training", label: "Training", description: "Workout plans, active sessions and exercise library", paths: ["/workout-planner", "/workout-session", "/exercise-library"] },
  { id: "plans", label: "Unlimited workout plans", description: "Save as many workout plans as you like. Without this a member can save 4", parent: "training", paths: [] },
  { id: "ready", label: "Every ready-made workout", description: "The medium and hard ready-made workouts. The easy ones come with Training", parent: "training", paths: [] },
  { id: "running", label: "Running", description: "Track runs, walks and rides on a map", paths: ["/run", "/run/live", "/run/activity"] },
  { id: "guided", label: "Guided runs and voice coach", description: "Sessions that tell you when to run and walk, zero to 5 km, and a voice in your ear", parent: "running", paths: [] },
  { id: "nutrition", label: "Nutrition", description: "Food diary, water and daily nutrition targets", paths: ["/nutrition"] },
  { id: "recipes", label: "Recipes", description: "Recipe search and saved recipes", parent: "nutrition", paths: ["/recipes"] },
  { id: "mealPlanner", label: "Meal planner", description: "Meal plans and calendar meal entries", parent: "nutrition", paths: ["/meal-planner"] },
  { id: "barcode", label: "Barcode scanner", description: "Food lookup by barcode inside Nutrition", parent: "nutrition", paths: [] },
  { id: "grocery", label: "Grocery list", description: "Shopping lists and meal-plan ingredients", parent: "nutrition", paths: ["/grocery", "/grocery-list"] },
  { id: "progress", label: "Progress", description: "Weight and workout totals", paths: ["/progress"] },
  { id: "body", label: "Progress photos and measurements", description: "Photos side by side, and waist, chest and arm sizes over time", parent: "progress", paths: [] },
  { id: "history", label: "Your full history", description: "Everything you ever logged. Without this a member sees the last 3 months, and nothing is deleted", parent: "progress", paths: [] },
  { id: "records", label: "Personal records", description: "Achievements and training challenges", paths: ["/records"] },
  { id: "calendar", label: "Calendar", description: "Workout scheduling and personal events", paths: ["/calendar"] },
  { id: "rewards", label: "Rewards", description: "Badges and member rewards", paths: ["/rewards"] },
  { id: "library", label: "Coach library", description: "Plans coaches publish for everyone. What a member's own coach shares is free for them", paths: ["/library", "/coaching"] },
  { id: "community", label: "Community", description: "Coach groups, classes and shared challenges. The community feed is open on every plan, and so are the groups of a member's own coach", paths: ["/community"] },
] as const;
export type FeatureId = typeof FEATURES[number]["id"];
export type PlanId = "free" | "plus" | "pro";
export type FeatureMode = "free" | "premium" | "disabled";
export interface FeaturePolicy { mode: FeatureMode; requiredPlan: "plus" | "pro"; label: string; message: string }
const policySchema = z.object({
  mode: z.enum(["free", "premium", "disabled"]).default("free"),
  requiredPlan: z.enum(["plus", "pro"]).default("plus"),
  label: z.string().max(60).default(""), message: z.string().max(300).default(""),
});
const membershipSchema = z.object({
  plusName: z.string().trim().min(1).max(40).catch("Pro").default("Pro"),
  proName: z.string().trim().min(1).max(40).catch("Premium").default("Premium"),
  plusPrice: z.string().trim().min(1).max(50).catch("R99 / month").default("R99 / month"),
  proPrice: z.string().trim().min(1).max(50).catch("R199 / month").default("R199 / month"),
  /** How many monthly payments a full year costs. */
  yearMonths: z.number().int().min(1).max(12).catch(10).default(10),
  /** A cheaper year for a while. It ends by itself, and the usual yearly price comes back. */
  offer: z.object({ months: z.number().int().min(1).max(11), until: z.string().refine(day => /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day))) }).nullable().catch(null).default(null),
  /** Off hides the second paid plan from everyone who doesn't already have it. */
  sellPremium: z.boolean().catch(true).default(true),
  showFuturePlans: z.boolean().catch(true).default(true),
  plusRoadmap: z.string().max(800).catch("").default("Advanced weekly progress insights\nAdaptive training recommendations\nDownloadable progress summaries"),
  proRoadmap: z.string().max(800).catch("").default("Everything planned for Pro\nEnhanced coaching insights and follow-ups\nDeeper performance and nutrition reports"),
  paywallTitle: z.string().max(120).catch("Your journey. More possibilities.").default("Your journey. More possibilities."),
  paywallDescription: z.string().max(400).catch("").default("Explore your current access and see what is planned next."),
  upgradeUrl: z.string().trim().refine(safeExternalUrl).catch("").default(""),
  upgradeLabel: z.string().max(50).catch("Explore membership").default("Explore membership"),
});
// The plans first shipped as Plus R79 and Pro R149. Settings that still hold exactly those values were never
// customised, so they follow the current names and prices. Anything an admin has changed is left alone.
const FIRST_PLANS = { plusName: "Plus", plusPrice: "R79 / month", proName: "Pro", proPrice: "R149 / month" } as const;
function currentPlans(saved: Record<string, unknown>) {
  if (!Object.entries(FIRST_PLANS).every(([key, value]) => saved[key] === value)) return saved;
  const { plusName, plusPrice, proName, proPrice, proRoadmap, ...rest } = saved;
  return { ...rest, ...(typeof proRoadmap === "string" ? { proRoadmap: proRoadmap.replace("Everything planned for Plus", "Everything planned for Pro") } : {}) };
}
export interface AccessConfig { features: Record<FeatureId, FeaturePolicy>; membership: z.infer<typeof membershipSchema> }
export const defaultPolicy = (): FeaturePolicy => ({ mode: "free", requiredPlan: "plus", label: "", message: "" });
export function normalizeAccessConfig(raw: unknown): AccessConfig {
  const data = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const features = data.features && typeof data.features === "object" ? data.features as Record<string, unknown> : {};
  return {
    features: Object.fromEntries(FEATURES.map(feature => {
      const result = policySchema.safeParse(features[feature.id] ?? (feature.id === "community" ? { mode: "disabled" } : {}));
      return [feature.id, result.success ? result.data : { ...defaultPolicy(), mode: "disabled" }];
    })) as Record<FeatureId, FeaturePolicy>,
    membership: membershipSchema.parse(data.membership && typeof data.membership === "object" ? currentPlans(data.membership as Record<string, unknown>) : {}),
  };
}
/** What each plan includes once paid plans open. Each plan also includes everything in the plans before it. */
export const PLAN_LAYOUT: Record<FeatureId, PlanId> = {
  training: "free", running: "free", nutrition: "free", progress: "free", calendar: "free", rewards: "free",
  plans: "plus", ready: "plus", guided: "plus", body: "plus", history: "plus",
  recipes: "plus", mealPlanner: "plus", grocery: "plus", barcode: "plus", records: "plus",
  library: "pro", community: "pro",
};
/** Turned-off features stay off, and names and messages an admin has written are kept. */
export function applyPlanLayout(config: AccessConfig): AccessConfig {
  return { ...config, features: Object.fromEntries(FEATURES.map(({ id }) => {
    // With only one paid plan on sale, what would belong to the second one stays open instead of leading to a plan nobody can buy.
    const policy = config.features[id], plan = PLAN_LAYOUT[id] === "pro" && !config.membership.sellPremium ? "free" : PLAN_LAYOUT[id];
    if (policy.mode === "disabled") return [id, policy];
    return [id, plan === "free" ? { ...policy, mode: "free" } : { ...policy, mode: "premium", requiredPlan: plan }];
  })) as Record<FeatureId, FeaturePolicy> };
}
/** The plans on sale, and the name of what a trial opens. */
export const paidPlans = ({ membership }: AccessConfig): ("plus" | "pro")[] => membership.sellPremium ? ["plus", "pro"] : ["plus"];
export const trialName = ({ membership }: AccessConfig) => membership.sellPremium ? membership.proName : membership.plusName;
/** What to advertise: the published plans, or the planned ones while everything is still free. */
export function advertisedAccess(config: AccessConfig) {
  return allAvailableFeaturesFree(config) ? applyPlanLayout(config) : config;
}
export const DEFAULT_ACCESS = normalizeAccessConfig({});
export function planFeatures(config: AccessConfig, plan: PlanId) {
  return FEATURES.filter(feature => resolveFeatureAccess(feature.id, config, { plan, features: [] }).state === "allowed");
}
export function allAvailableFeaturesFree(config: AccessConfig) {
  return FEATURES.every(feature => resolveFeatureAccess(feature.id, config, { plan: "free", features: [] }).state !== "premium");
}
export function membershipInterestPlan(raw: unknown): "plus" | "pro" | null {
  const plan = raw && typeof raw === "object" && "plan" in raw ? raw.plan : null;
  return plan === "plus" || plan === "pro" ? plan : null;
}
export interface MemberAccess { plan: PlanId; features: FeatureId[]; expiresAt?: unknown; trialStartedAt?: unknown }
export function normalizeMemberAccess(raw: unknown): MemberAccess {
  const data = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  return { plan: data.plan === "plus" || data.plan === "pro" ? data.plan : "free", features: Array.isArray(data.features) ? data.features.filter((f): f is FeatureId => FEATURES.some(def => def.id === f)) : [], expiresAt: data.expiresAt, trialStartedAt: data.trialStartedAt };
}
export function expiryMillis(value: unknown): number | null {
  if (value == null) return null;
  if (value instanceof Date) return value.getTime();
  if (typeof value === "object" && "toMillis" in value && typeof value.toMillis === "function") return value.toMillis();
  if (typeof value === "object" && "seconds" in value && typeof value.seconds === "number") return value.seconds * 1000;
  // Invalid or user-edited expiry never grants access.
  return 0;
}
/** Every new account gets the top plan for this long. firestore.rules and the Edge Function check the same 14 days. */
export const TRIAL_DAYS = 14;
const DAY = 86_400_000;
export function trialEndsAt(member: MemberAccess): number | null {
  const started = expiryMillis(member.trialStartedAt);
  return started ? started + TRIAL_DAYS * DAY : null;
}
export function trialDaysLeft(member: MemberAccess, now = Date.now()) {
  const ends = trialEndsAt(member);
  return ends === null ? 0 : Math.min(TRIAL_DAYS, Math.max(0, Math.ceil((ends - now) / DAY)));
}
/** The plan the member can use right now, counting the trial and any expiry date. */
export function currentPlan(member: MemberAccess, now = Date.now()): PlanId {
  if (trialDaysLeft(member, now) > 0) return "pro";
  const expires = expiryMillis(member.expiresAt);
  return expires === null || expires > now ? member.plan : "free";
}
export type AccessState = "allowed" | "premium" | "disabled";
export function featureDefinition(id: FeatureId) { return FEATURES.find(feature => feature.id === id)!; }
export function featureForPath(path: string): FeatureId | undefined {
  // React Router also matches case variants, trailing slashes and encoded paths.
  // Access checks must resolve those URLs to the same feature as its normal route.
  let canonical: string;
  try { canonical = decodeURIComponent(path).replace(/\/+$/, "").toLowerCase(); } catch { return undefined; }
  return FEATURES.find(feature => (feature.paths as readonly string[]).includes(canonical))?.id;
}
export function resolveFeatureAccess(id: FeatureId, config: AccessConfig, member: MemberAccess, now = Date.now()): { state: AccessState; policy: FeaturePolicy; feature: FeatureId } {
  const definition = featureDefinition(id);
  const parent = "parent" in definition ? resolveFeatureAccess(definition.parent, config, member, now) : null;
  if (config.features[id].mode === "disabled") return { state: "disabled", policy: config.features[id], feature: id };
  if (parent?.state === "disabled") return parent;
  if (parent?.state === "premium") return parent;
  const policy = config.features[id];
  const expires = expiryMillis(member.expiresAt);
  const current = expires === null || expires > now;
  const plan = currentPlan(member, now);
  const meetsPlan = policy.requiredPlan === "pro" ? plan === "pro" : plan !== "free";
  const allowed = policy.mode === "free" || meetsPlan || (current && member.features.includes(id));
  return { state: allowed ? "allowed" : "premium", policy, feature: id };
}
