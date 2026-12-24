import { auth } from "./firebase";
import { databaseCall } from "./data/live";
import { APP_BASE, appRoute } from "./app-paths";
import type { PaidPlan } from "./money";

const URL_BASE = import.meta.env.VITE_FITX_DB_URL as string | undefined, KEY = import.meta.env.VITE_FITX_DB_KEY as string | undefined;
export interface Subscription { plan: PaidPlan; months: 1 | 12; cents: number; status: "active" | "attention" | "non-renewing"; next: string | null; card: string }
export interface MyPayments { open: boolean; test: boolean; sub: Subscription | null }
export interface PayAdmin { key: "live" | "test" | "wrong" | "none"; heard: string | null; testers: string[]; subs: (Subscription & { uid: string })[] }

const SAYS: Record<string, string> = {
  "signed-out": "Your sign-in has expired. Sign in again and try once more.", closed: "Card payments aren't open for your account yet.", already: "You already pay for this plan.", limit: "You've opened the payment page many times. Wait an hour and try again.",
  "no-price": "This plan doesn't have a price yet. Ask support for help.", "not-configured": "The Paystack key hasn't been added yet.", "wrong-key": "Paystack didn't accept the key. Copy the secret key again and replace the one that's saved.", none: "There's no card payment to change.", denied: "Only an administrator can do that.",
};
export class PaymentError extends Error { constructor(public code: string) { super(SAYS[code] ?? "We couldn't reach Paystack. Nothing was changed. Try again in a moment."); } }
/** Talks to our own server function. The Paystack key stays there. */
async function send<T>(body: Record<string, unknown>): Promise<T> {
  const user = auth.currentUser; if (!user) throw new PaymentError("signed-out"); if (!URL_BASE || !KEY) throw new PaymentError("not-configured");
  const post = async (fresh: boolean) => fetch(`${URL_BASE}/functions/v1/paystack`, { method: "POST", headers: { "Content-Type": "application/json", apikey: KEY, Authorization: `Bearer ${await user.getIdToken(fresh)}` }, body: JSON.stringify(body) });
  let response: Response; try { response = await post(false); if (response.status === 401) response = await post(true); } catch { throw new PaymentError("unavailable"); }
  const answer = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new PaymentError(answer.error ?? "unavailable");
  return answer;
}
const ask = <T,>(name: string, args: Record<string, unknown> = {}) => databaseCall(auth)(name, args) as Promise<T>;
export const payments = {
  mine: () => ask<MyPayments | null>("fitx_pay_mine"),
  admin: () => ask<PayAdmin>("fitx_pay_admin"),
  testers: (uids: string[]) => ask<null>("fitx_pay_testers", { p_uids: uids }),
  checkout: (plan: PaidPlan, months: 1 | 12) => send<{ url: string }>({ action: "checkout", plan, months, back: `${window.location.origin}${APP_BASE}` }),
  confirm: (reference: string) => send<{ status: "paid" | "pending" | "failed" }>({ action: "confirm", reference }),
  cancel: (uid?: string) => send<{ stopped: number }>({ action: "cancel", ...(uid ? { uid } : {}) }),
  card: () => send<{ url: string }>({ action: "card" }),
  check: () => send<{ live: boolean }>({ action: "check" }),
};
export const WEBHOOK = `${URL_BASE}/functions/v1/paystack`;
export const VAULT = `https://supabase.com/dashboard/project/${/\/\/([a-z0-9]+)\./.exec(URL_BASE ?? "")?.[1] ?? "_"}/integrations/vault/secrets`;
/** Paystack sends people back to the front of the app with a reference. This carries it to the plans page before anything loads. */
export function returnFromPaystack() {
  const reference = new URLSearchParams(window.location.search).get("reference") ?? "";
  if (/^fitx-[0-9a-f-]{36}$/.test(reference)) window.history.replaceState(null, "", appRoute(`/membership?paid=${reference}`));
}
