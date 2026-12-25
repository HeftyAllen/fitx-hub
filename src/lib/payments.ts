import { auth } from "./firebase";
import { databaseCall } from "./data/live";
import { APP_BASE, appRoute } from "./app-paths";
import type { PaidPlan } from "./money";

const URL_BASE = import.meta.env.VITE_FITX_DB_URL as string | undefined, KEY = import.meta.env.VITE_FITX_DB_KEY as string | undefined;
export interface Subscription { plan: PaidPlan; months: 1 | 12; cents: number; status: "active" | "attention" | "non-renewing"; next: string | null; card: string }
/** Every way to pay besides a card. Only the first two can renew by themselves, which is Paystack's rule. */
export const WAYS = { apple_pay: "Apple Pay", google_pay: "Google Pay", capitec_pay: "Capitec Pay", eft: "Instant EFT", qr: "Scan to Pay" } as const;
export type Way = keyof typeof WAYS;
export const renews = (way: Way) => way === "apple_pay" || way === "google_pay";
/** Apple Pay only shows where Apple offers it. */
export const fits = (way: Way) => way !== "apple_pay" || "ApplePaySession" in window;
export interface MyPayments { open: boolean; test: boolean; ways: Way[]; sub: Subscription | null }
export interface Order { plan: PaidPlan; months: 1 | 12; once: boolean; way: Way | "card"; cents: number; phone?: string }
/** A payment to finish in Paystack's window. */
export interface Opened { url: string; code: string; reference: string }
/** A payment to finish on our own screen: a request waiting in someone's Capitec app, or a code to scan. */
export interface Direct { reference: string; seconds?: number; image?: string }
/** "+27 82 123 4567" and "082 123 4567" are the same number. Null when it isn't a South African cellphone. */
export function cellphone(text: string) { const digits = text.replace(/\D/g, "").replace(/^(00)?27(?=\d{9}$)/, "0"); return /^0[6-8]\d{8}$/.test(digits) ? digits : null; }
/** `days` is how far it is past the time already paid for. It is 0 for the day they have now. */
export interface DayChoice { day: number; date: string; days: number; cents: number }
export interface PayAdmin { key: "live" | "test" | "wrong" | "none"; heard: string | null; testers: string[]; ways: Way[]; subs: (Subscription & { uid: string })[] }

const SAYS: Record<string, string> = {
  "signed-out": "Your sign-in has expired. Sign in again and try once more.", closed: "Payments aren't open for your account yet.", already: "You already pay for this plan.", limit: "You've opened the payment page many times. Wait an hour and try again.",
  "price-changed": "The price has changed since you opened this page. Refresh to see the new one. You weren't charged.", "way-off": "That way to pay isn't ready yet. Choose another one. You weren't charged.",
  "no-price": "This plan doesn't have a price yet. Ask support for help.", "not-configured": "The Paystack key hasn't been added yet.", "wrong-key": "Paystack didn't accept the key. Copy the secret key again and replace the one that's saved.", phone: "Enter a South African cellphone number, like 082 123 4567.",
  "capitec-none": "Capitec couldn't find an app for that number. Check the number, and that your Capitec app is installed and up to date. You weren't charged.", "capitec-blocked": "Your Capitec app is blocking requests from us. Ask Capitec to unblock them, or choose another way to pay. You weren't charged.",
  "capitec-repeat": "Capitec already had a request for this amount. Look for it in your Capitec app, or wait a few minutes and try again.", "day-soon": "Your next payment is only a few days away. Change the day once it has gone through.", moving: "Your renewal day is already being changed. Give it a few minutes, then look again.", "day-closed": "This card can't be moved to another day. Change your card first, then try again.", declined: "Your card said no, so nothing changed. Check it with your bank, or change your card first.",
  none: "There's no card payment to change.", denied: "Only an administrator can do that.",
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
  ways: (ways: Way[]) => ask<null>("fitx_pay_ways", { p_ways: ways }),
  /** The price on the screen goes along, and the server refuses if it would charge anything else. */
  checkout: (order: Order) => send<Opened | Direct>({ action: "checkout", ...order, own: true, back: `${window.location.origin}${APP_BASE}` }),
  confirm: (reference: string) => send<{ status: "paid" | "pending" | "failed" }>({ action: "confirm", reference }),
  cancel: (uid?: string) => send<{ stopped: number }>({ action: "cancel", ...(uid ? { uid } : {}) }),
  card: () => send<{ url: string }>({ action: "card" }),
  /** The days a plan could renew on, with what the days until then cost. */
  days: () => send<{ choices: DayChoice[]; joined: number; next: string }>({ action: "days" }),
  move: (day: number, cents: number) => send<{ status: "paid" | "pending" | "open"; reference: string; next?: string; url?: string }>({ action: "move", day, cents }),
  check: () => send<{ live: boolean }>({ action: "check" }),
};
export const WEBHOOK = `${URL_BASE}/functions/v1/paystack`;
export const VAULT = `https://supabase.com/dashboard/project/${/\/\/([a-z0-9]+)\./.exec(URL_BASE ?? "")?.[1] ?? "_"}/integrations/vault/secrets`;
/** Paystack sends people back to the front of the app with a reference. This carries it to the plans page before anything loads. */
export function returnFromPaystack() {
  const asked = new URLSearchParams(window.location.search), reference = asked.get("reference") ?? "", again = /^(plus|pro)-(1|12)$/.exec(asked.get("again") ?? "");
  // They pressed cancel over there, so they land back where they were.
  if (again) window.history.replaceState(null, "", appRoute(`/membership/checkout?plan=${again[1]}${again[2] === "12" ? "&yearly=1" : ""}`));
  if (/^fitx-[0-9a-f-]{36}$/.test(reference)) window.history.replaceState(null, "", appRoute(`/membership?paid=${reference}`));
}

/** One window for the whole visit. Paystack's script keeps the first callbacks it was given for a payment, so they always look up the current try here. */
let popup: { resumeTransaction(code: string, on: object): unknown } | null = null, now: { loaded: () => void; end: (how: "paid" | "closed" | "broken") => void } | null = null;
/** Phones and tablets. A bank's page inside a window inside our page comes out tiny there, so they get Paystack's own full page. */
const handheld = () => window.matchMedia?.("(max-width: 820px), (pointer: coarse)").matches ?? false;
/**
 * Opens Paystack's secure window on top of the app. "closed" means they shut it, which for a bank payment doesn't prove they didn't pay.
 * On a phone, or if the window can't load, they go to Paystack's full page instead and never come back to this function.
 */
export async function openPaystack({ code, url }: Opened): Promise<"paid" | "closed"> {
  let how: "paid" | "closed" | "broken" = "broken";
  if (!handheld()) try {
    popup ??= new (await import("@paystack/inline-js")).default();
    how = await new Promise(resolve => {
      const slow = setTimeout(() => resolve("broken"), 15_000);
      now = { loaded: () => clearTimeout(slow), end: result => { clearTimeout(slow); resolve(result); } };
      popup!.resumeTransaction(code, { onLoad: () => now?.loaded(), onSuccess: () => now?.end("paid"), onCancel: () => now?.end("closed"), onError: () => now?.end("broken") });
    });
  } catch { /* The full page below still works. */ } finally { now = null; }
  if (how !== "broken") return how;
  window.location.assign(url); return new Promise<never>(() => {});
}
