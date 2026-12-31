import { auth } from "@/lib/firebase";
import { databaseCall } from "@/lib/data/live";
import { currentPlan, expiryMillis, trialDaysLeft, type AccessConfig, type MemberAccess, type PlanId } from "./feature-access";
import { parseMonthlyPrice, yearlyMonths } from "./plan-pricing";

export type EntryKind = "payment" | "refund" | "cost";
export type PaidPlan = Exclude<PlanId, "free">;
export type Method = "cash" | "eft" | "card" | "other";
export interface Entry { id: string; kind: EntryKind; status: "paid" | "pending" | "failed" | "cancelled"; cents: number; day: string; uid: string | null; name: string; plan: PaidPlan | null; months: number | null; method: string; note: string; provider: string }
export interface MonthTotal { month: string; in: number; back: number; out: number }
export interface Cover { uid: string; plan: PaidPlan; monthly: number; until: string }
export interface MoneySummary { months: MonthTotal[]; paying: Cover[]; waiting: number; failed: number }
export interface NewEntry { id: string; kind: EntryKind; cents: number; day: string; uid?: string; plan?: PaidPlan; months?: number; method: Method; note: string }

const ask = <T,>(name: string, args: Record<string, unknown> = {}) => databaseCall(auth)(`fitx_money_${name}`, args) as Promise<T>;
export const money = {
  summary: (today: string) => ask<MoneySummary>("summary", { p_today: today }),
  list: (options: { kind?: EntryKind; from?: string; to?: string; skip?: number; limit?: number } = {}) => ask<Entry[]>("list", { p_kind: options.kind ?? null, p_from: options.from ?? null, p_to: options.to ?? null, p_skip: options.skip ?? 0, p_limit: options.limit ?? 50 }),
  add: (entry: NewEntry) => ask<null>("add", { p_id: entry.id, p_kind: entry.kind, p_cents: entry.cents, p_day: entry.day, p_uid: entry.uid ?? null, p_plan: entry.plan ?? null, p_months: entry.months ?? null, p_method: entry.method, p_note: entry.note }),
  cancel: (id: string) => ask<null>("cancel", { p_id: id }),
};
export const KIND: Record<EntryKind, string> = { payment: "Payment", refund: "Refund", cost: "Cost" };
export const METHOD: Record<Method, string> = { cash: "Cash", eft: "EFT", card: "Card machine", other: "Other" };

/** R1,234 or R1,234.50. Cents only show when there are any. */
export function rand(cents: number) {
  const whole = Math.abs(cents) % 100 === 0;
  return `${cents < 0 ? "−" : ""}R${(Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
}
/** Reads 99, 99.50, 99,50, R1,234.50 and 1 234. Anything else is null. */
export function readRand(text: string): number | null {
  const typed = text.replace(/^\s*r/i, "").replace(/\s/g, "");
  const plain = /^\d+,\d{1,2}$/.test(typed) ? typed.replace(",", ".") : typed.replace(/,(?=\d{3}(\D|$))/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(plain)) return null;
  const cents = Math.round(Number(plain) * 100);
  return cents > 0 && cents <= 100_000_000 ? cents : null;
}
/** The same day some months on. The 31st becomes the last day of a shorter month. */
export function addMonths(from: Date, months: number) {
  const day = from.getDate(), next = new Date(from.getFullYear(), from.getMonth() + months, 1, 23, 59, 59);
  next.setDate(Math.min(day, new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()));
  return next;
}
/** Paying early for the same plan adds to the time left. A different plan starts now. */
export function paidUntil(access: MemberAccess, plan: PaidPlan, months: number, now = new Date()) {
  const ends = expiryMillis(access.expiresAt);
  return addMonths(access.plan === plan && ends && ends > now.getTime() ? new Date(ends) : now, months);
}
export const planPrice = (config: AccessConfig, plan: PaidPlan) => { const price = parseMonthlyPrice(plan === "plus" ? config.membership.plusPrice : config.membership.proPrice); return price ? price.amount * 100 : null; };
export const planName = (config: AccessConfig, plan: PlanId) => plan === "free" ? "Free" : plan === "plus" ? config.membership.plusName : config.membership.proName;
/** What so many months should cost, with the yearly price for each full year. */
export function priceFor(config: AccessConfig, plan: PaidPlan, months: number) {
  const monthly = planPrice(config, plan);
  return monthly === null ? null : monthly * (Math.floor(months / 12) * yearlyMonths(config.membership) + months % 12);
}
export type Standing = "paid" | "given" | "trial" | "free";
/** Where a member stands today. "Given" means they have a plan that no payment covers. */
export function standing(access: MemberAccess, paying: boolean, now = Date.now()): { standing: Standing; plan: PlanId; ends: number | null } {
  const ends = expiryMillis(access.expiresAt), own = access.plan !== "free" && (ends === null || ends > now);
  if (own) return { standing: paying ? "paid" : "given", plan: access.plan, ends };
  if (trialDaysLeft(access, now)) return { standing: "trial", plan: currentPlan(access, now), ends: now + trialDaysLeft(access, now) * 864e5 };
  return { standing: "free", plan: "free", ends: null };
}
/** 1st, 22nd, 28th. */
export const nth = (day: number) => `${day}${day % 100 > 10 && day % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][day % 10] ?? "th"}`;
export const shortDay = (value: string | number | Date) => new Date(typeof value === "string" && value.length === 10 ? `${value}T12:00:00` : value).toLocaleDateString("en-ZA", { day: "numeric", month: "short", ...(new Date(value).getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });
export const monthName = (month: string, style: "short" | "long" = "short") => new Date(`${month}-15T12:00:00`).toLocaleDateString("en-ZA", { month: style });
