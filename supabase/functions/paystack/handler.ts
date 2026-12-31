/**
 * Everything between Kilojoy and Paystack. The secret key never leaves this function, prices come from our own settings,
 * and a message from Paystack is only a hint: the payment is always looked up again before anything is recorded.
 */
export interface Env { databaseUrl: string; serviceKey: string; fetch: typeof fetch; wait?: (ms: number) => Promise<void> }
type Json = Record<string, any>;
const API = "https://api.paystack.co";
/** Where Paystack may send people back to. Add the address here when the app gets its own domain. */
const HOMES = /^(https:\/\/heftyallen\.github\.io\/fitx-hub\/|http:\/\/(localhost|127\.0\.0\.1):\d{2,5}\/)$/;
const HEADERS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" } });
/** Paystack can charge these again by itself. The others are paid once, by hand. */
const RENEWS = ["card", "apple_pay", "google_pay"];
/** What Paystack answers when Capitec turns a request away, as the app names it. */
const TURNED_AWAY: Record<string, string> = { not_found: "capitec-none", charge_restricted: "capitec-blocked", amount_exceed_limit: "capitec-repeat" };
class Refused extends Error { constructor(public status: number, public code: string) { super(code); } }

/**
 * Kilojoy first shipped as Plus R79 and Pro R149. Settings that still hold exactly those were never edited, and the app shows today's names and prices for them,
 * so the same has to happen here. Must match currentPlans in src/lib/feature-access.ts, or people are charged something they didn't see.
 */
export function currentPlans(saved: Json): Json {
  const first = saved.plusName === "Plus" && saved.plusPrice === "R79 / month" && saved.proName === "Pro" && saved.proPrice === "R149 / month";
  return first ? { yearMonths: saved.yearMonths, offer: saved.offer } : saved;
}
/** How many monthly payments a year costs today: an offer until the end of its last day in South Africa, then the usual. Must match yearOffer in src/lib/plan-pricing.ts. */
export function yearlyMonths(membership: Json, now = Date.now()): number {
  const year = Number(membership.yearMonths ?? 10), usual = Number.isInteger(year) && year >= 1 && year <= 12 ? year : 10, offer = membership.offer as { months?: unknown; until?: unknown } | null | undefined;
  const months = offer?.months, until = String(offer?.until ?? "");
  return Number.isInteger(months) && (months as number) >= 1 && (months as number) < usual && /^\d{4}-\d{2}-\d{2}$/.test(until) && Date.parse(`${until}T24:00:00+02:00`) > now ? months as number : usual;
}
/** The price in cents, read the same way the app reads "R99 / month". Null when it isn't a price. */
export function priceCents(saved: Json, plan: "plus" | "pro", months: 1 | 12, now = Date.now()): number | null {
  const membership = currentPlans(saved);
  const text = String(membership[plan === "plus" ? "plusPrice" : "proPrice"] ?? (plan === "plus" ? "R99 / month" : "R199 / month"));
  const found = /^R\s?(\d[\d\s,]*(?:\.\d{1,2})?)\s*(?:\/|per|a)\s*mo(?:nth)?$/i.exec(text.trim());
  const monthly = found ? Math.round(Number(found[1].replace(/[\s,]/g, "")) * 100) : 0;
  return monthly > 0 ? months === 1 ? monthly : monthly * yearlyMonths(membership, now) : null;
}
export interface DayChoice { day: number; date: string; days: number; cents: number }
/** Paystack bills everyone from the 29th on the 28th, because of February, so that's the latest day there is. */
const DAYS = [1, 15, 25, 28];
/** Every day a plan could renew on: when that would first be, and what the days until then cost at the plan's own price, rounded down to a whole rand. */
export function dayChoices(next: string, cents: number, months: number, joined: number): DayChoice[] {
  // South Africa is two hours ahead all year, so the calendar day is read there.
  const at = new Date(Date.parse(next) + 72e5), year = at.getUTCFullYear(), month = at.getUTCMonth(), today = at.getUTCDate(), start = Date.UTC(year, month, today);
  const whole = months === 12 ? 365 : Math.round((Date.UTC(year, month + 1, Math.min(today, 28)) - Date.UTC(year, month, Math.min(today, 28))) / 864e5);
  return [...new Set([...DAYS, Math.min(28, Math.max(1, joined))])].sort((a, b) => a - b).map(day => {
    const date = Date.UTC(year, month + (day < today ? 1 : 0), day), days = Math.round((date - start) / 864e5);
    // Eight in the morning, so nobody is charged in the middle of the night.
    return { day, date: new Date(date + 6 * 36e5).toISOString(), days, cents: days ? Math.max(100, Math.floor(cents * days / whole / 100) * 100) : 0 };
  });
}
export async function signature(secret: string, body: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)))].map(byte => byte.toString(16).padStart(2, "0")).join("");
}
const same = (a: string, b: string) => { let different = a.length ^ b.length; for (let i = 0; i < a.length; i++) different |= a.charCodeAt(i) ^ (b.charCodeAt(i) || 0); return different === 0; };
const cardName = (card: Json | null | undefined) => card?.last4 ? `${String(card.brand || card.card_type || "Card").trim().split(" ")[0]} ending ${card.last4}` : "";
const planCode = (value: Json) => typeof value.plan === "string" ? value.plan : value.plan?.plan_code ?? value.plan_object?.plan_code ?? null;

export async function handle(request: Request, env: Env): Promise<Response> {
  if (request.method === "OPTIONS") return new Response("ok", { headers: HEADERS });
  if (request.method !== "POST") return reply(405, { error: "invalid" });
  const raw = await request.text(), signed = request.headers.get("x-paystack-signature");
  const rpc = async (name: string, args: unknown, headers: Record<string, string>) => {
    const response = await env.fetch(`${env.databaseUrl}/rest/v1/rpc/${name}`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(args) });
    if (!response.ok) { if (response.status === 401 || response.status === 403) throw new Refused(401, "signed-out"); throw new Error(`${name} answered ${response.status}`); }
    const text = await response.text(); return text ? JSON.parse(text) : null;
  };
  const server = (name: string, args: unknown = {}) => rpc(name, args, { Authorization: `Bearer ${env.serviceKey}`, apikey: env.serviceKey });
  const member = (name: string, args: unknown = {}) => rpc(name, args, { Authorization: request.headers.get("authorization") ?? "", apikey: request.headers.get("apikey") ?? "" });
  let secret = "", live = false;
  const unlock = async () => { secret = await server("fitx_pay_key") ?? ""; if (!secret) throw new Refused(503, "not-configured"); live = secret.startsWith("sk_live_"); };
  const paystack = async (method: "GET" | "POST", path: string, body?: unknown): Promise<Json> => {
    const response = await env.fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const answer = await response.json().catch(() => ({})) as Json;
    if (response.status === 401) throw new Refused(503, "wrong-key");
    const code = String(answer.code ?? answer.data?.code ?? "");
    if (path === "/charge" && TURNED_AWAY[code]) throw new Refused(409, TURNED_AWAY[code]);
    // Capitec Pay answers with a type where everything else answers with a status.
    if (!response.ok || (answer.status !== true && answer.type !== "success")) { console.error(`Paystack ${method} ${path.split("?")[0].replace(/[A-Z]+_\w+/g, "…")} answered ${response.status}: ${String(answer.message ?? "").slice(0, 160)}`); throw Object.assign(new Refused(502, "unavailable"), { missing: response.status === 404 || response.status === 400 }); }
    return answer.data ?? {};
  };
  const stop = async (list: { code: string; token: string }[]) => {
    for (const { code, token } of list) {
      // Already stopped on their side is fine. The lookup afterwards decides, not this answer.
      await paystack("POST", "/subscription/disable", { code, token }).catch(error => { if (!(error as { missing?: boolean }).missing) throw error; });
      const now = await paystack("GET", `/subscription/${encodeURIComponent(code)}`);
      if (now.status === "active" || now.status === "attention") throw new Refused(502, "unavailable");
      await keep(now);
    }
  };
  /** Saves how a subscription stands now. Answers whose it is, or null when it isn't ours. */
  const keep = async (sub: Json): Promise<string | null> => {
    const args = { p_live: live, p_code: sub.subscription_code, p_token: sub.email_token ?? "", p_customer: sub.customer?.customer_code ?? "", p_plan_code: planCode(sub) ?? "", p_status: sub.status, p_next: sub.next_payment_date ?? null, p_card: cardName(sub.authorization), p_started: sub.createdAt ?? sub.created_at ?? null };
    return await server("fitx_pay_sub", args);
  };
  /** Nobody pays for two plans: only the subscription they started last keeps going. */
  const replaced = async (uid: string) => stop(await server("fitx_pay_subs", { p_uid: uid, p_live: live, p_replaced: true }));
  const settle = async (reference: string) => {
    const paid = await paystack("GET", `/transaction/verify/${encodeURIComponent(reference)}`);
    if (paid.status !== "success") return { result: String(paid.status ?? "pending"), paid };
    const done = await server("fitx_pay_settle", { p_ref: paid.reference, p_live: live, p_cents: Number(paid.amount), p_currency: paid.currency, p_customer: paid.customer?.customer_code ?? "", p_plan_code: planCode(paid), p_method: String(paid.channel ?? "card").slice(0, 20) }) as Json;
    return { ...done, result: done.result as string, paid } as Json & { result: string; paid: Json };
  };
  const theirs = async (paid: Json): Promise<Json[]> => { const list = await paystack("GET", `/subscription?perPage=50&customer=${encodeURIComponent(String(paid.customer?.id ?? ""))}`); return Array.isArray(list) ? list : []; };
  /** Extra days are paid for, so a subscription that starts on the new date takes over from the old one. */
  const shift = async (reference: string) => {
    const move = await server("fitx_pay_moving", { p_ref: reference, p_live: live }) as { uid: string; from: string; to: string } | null; if (!move) return;
    const old = await paystack("GET", `/subscription/${encodeURIComponent(move.from)}`);
    // If they stopped renewing in the meantime, it stays stopped. The days they paid for are theirs.
    if (old.status === "active") {
      const made = await paystack("POST", "/subscription", { customer: old.customer?.customer_code, plan: planCode(old), authorization: old.authorization?.authorization_code, start_date: move.to });
      await keep(await paystack("GET", `/subscription/${encodeURIComponent(made.subscription_code)}`)); await replaced(move.uid);
    }
    await server("fitx_pay_moved", { p_ref: reference });
  };
  /** After a payment: picks up the subscription Paystack made for it, and ends the ones it replaced. */
  const follow = async (done: Json & { paid: Json }) => {
    if (done.moves) { await shift(done.paid.reference); return true; }
    if (done.once) { await stop(await server("fitx_pay_older", { p_ref: done.paid.reference, p_live: live })); return true; }
    if (!done.paid.customer?.id) return;
    const subs = await theirs(done.paid);
    if (done.result === "gone") { await stop(subs.filter(item => item.status === "active" || item.status === "attention").map(item => ({ code: item.subscription_code, token: item.email_token }))); return; }
    for (const sub of subs) await keep(sub);
    if (done.uid) await replaced(done.uid);
    return subs.some(sub => sub.status === "active");
  };

  try {
    if (signed !== null) {
      await unlock();
      if (!same(await signature(secret, raw), signed)) return reply(401, { error: "invalid" });
      const event = JSON.parse(raw) as { event?: string; data?: Json }, data = event.data ?? {};
      await server("fitx_pay_heard");
      if (event.event === "charge.success" && data.reference) { const done = await settle(String(data.reference)); if (["paid", "again", "gone"].includes(done.result)) await follow(done); }
      else if (/^subscription\.(create|disable|not_renew)$/.test(event.event ?? "") && data.subscription_code) { const uid = await keep(await paystack("GET", `/subscription/${encodeURIComponent(String(data.subscription_code))}`)); if (uid) await replaced(uid); }
      else if (/^invoice\.(update|payment_failed)$/.test(event.event ?? "") && data.subscription?.subscription_code) await keep(await paystack("GET", `/subscription/${encodeURIComponent(String(data.subscription.subscription_code))}`));
      else if (event.event === "refund.processed" && data.transaction_reference && Number(data.amount) > 0)
        await server("fitx_pay_refund", { p_ref: String(data.transaction_reference), p_refund: String(data.refund_reference ?? data.id ?? data.transaction_reference), p_live: live, p_cents: Number(data.amount) });
      return reply(200, { ok: true });
    }
    const body = (() => { try { return JSON.parse(raw) as Json; } catch { return null; } })();
    if (!body || typeof body !== "object") return reply(400, { error: "invalid" });
    if (body.action === "checkout") {
      if (!["plus", "pro"].includes(body.plan) || ![1, 12].includes(body.months) || typeof body.once !== "boolean" || typeof body.way !== "string" || !(body.once || RENEWS.includes(body.way)) || !HOMES.test(String(body.back))) return reply(400, { error: "invalid" });
      const who = await member("fitx_pay_start", { p_plan: body.plan, p_months: body.months }) as Json;
      if (who.status !== "ok") return reply(({ "signed-out": 401, closed: 403, already: 409, limit: 429 } as Record<string, number>)[who.status] ?? 400, { error: who.status });
      const cents = priceCents(who.membership, body.plan, body.months); if (!cents) return reply(409, { error: "no-price" });
      // Nobody is ever charged a price other than the one on their screen.
      if (body.cents !== cents) return reply(409, { error: "price-changed" });
      if (body.way !== "card" && !(who.ways as string[] ?? []).includes(body.way)) return reply(409, { error: "way-off" });
      const phone = String(body.phone ?? "");
      if (body.own && body.way === "capitec_pay" && !/^0[6-8]\d{8}$/.test(phone)) return reply(400, { error: "phone" });
      await unlock();
      const once = body.once, price = { p_live: live, p_plan: body.plan, p_months: body.months, p_cents: cents };
      let code = once ? null : await server("fitx_pay_plan", price) as string | null;
      if (!once && !code) {
        const plans = currentPlans(who.membership), name = `${String(plans[body.plan === "plus" ? "plusName" : "proName"] ?? (body.plan === "plus" ? "Pro" : "Premium")).slice(0, 40)} ${body.months === 12 ? "yearly" : "monthly"}`;
        const made = await paystack("POST", "/plan", { name, amount: cents, interval: body.months === 12 ? "annually" : "monthly", currency: "ZAR" });
        code = await server("fitx_pay_plan", { ...price, p_code: made.plan_code });
      }
      const open = async (reference: string) => { await server("fitx_pay_checkout", { p_ref: reference, p_live: live, p_uid: who.uid, p_plan: body.plan, p_months: body.months, p_cents: cents, p_once: once }); return reference; };
      // These two need no card details, so the app shows its own screen for them. If Paystack won't take it this way, its own window still can.
      if (body.own && once && (body.way === "capitec_pay" || body.way === "qr")) {
        const reference = await open(`fitx-${crypto.randomUUID()}`);
        const asked = await paystack("POST", "/charge", { email: who.email, amount: String(cents), currency: "ZAR", reference, ...(body.way === "qr" ? { qr: { provider: "scan-to-pay" } } : { capitec_pay: { identifier_key: "CELLPHONE", identifier_value: phone } }) })
          .catch(error => { if ((error as { missing?: boolean }).missing) return null; throw error; });
        const image = String(asked?.url ?? ""), theirs = String(asked?.transaction?.reference ?? asked?.reference ?? reference);
        if (asked && asked.status !== "failed" && (body.way === "capitec_pay" || image.startsWith("https://"))) {
          // Their samples show a reference of their own. If they ever use one, the payment still has to find its way back to this person.
          if (theirs !== reference) await open(theirs);
          return reply(200, body.way === "qr" ? { reference: theirs, image } : { reference: theirs, seconds: Math.min(Math.max(Number(asked.timeToLive) || 120, 30), 600) });
        }
      }
      const reference = await open(`fitx-${crypto.randomUUID()}`);
      // Both wallets sit on Paystack's card screen, so they need the card channel beside them.
      const channels = RENEWS.includes(body.way) && body.way !== "card" ? [body.way, "card"] : [body.way];
      const page = await paystack("POST", "/transaction/initialize", { email: who.email, amount: String(cents), currency: "ZAR", ...(code ? { plan: code } : {}), reference, callback_url: body.back, channels, metadata: { cancel_action: `${body.back}?again=${body.plan}-${body.months}` } })
        .catch(error => { throw body.way !== "card" && (error as { missing?: boolean }).missing ? new Refused(409, "way-off") : error; });
      return reply(200, { url: page.authorization_url, code: page.access_code, reference });
    }
    const who = await member("fitx_pay_who") as { uid: string; admin: boolean } | null;
    if (!who) return reply(401, { error: "signed-out" });
    if (body.action === "check") { if (!who.admin) return reply(403, { error: "denied" }); await unlock(); await paystack("GET", "/plan?perPage=1"); return reply(200, { live }); }
    if (body.action === "confirm") {
      if (!/^[\w-]{6,80}$/.test(String(body.reference))) return reply(400, { error: "invalid" });
      await unlock(); const done = await settle(body.reference);
      // A bank payment can still be on its way while Paystack calls it abandoned, so nobody is told it failed.
      if (!["paid", "again"].includes(done.result)) return reply(200, { status: ["failed", "reversed"].includes(done.result) || (done.result === "abandoned" && planCode(done.paid)) ? "failed" : "pending" });
      // Paystack makes the subscription a moment after the payment. If it takes longer, its own message brings it.
      for (let turn = 0; turn < 3; turn++) { if (await follow(done).catch(() => false)) break; await (env.wait ?? (ms => new Promise(done => setTimeout(done, ms))))(1200); }
      return reply(200, { status: "paid" });
    }
    if (body.action === "days" || body.action === "move") {
      const mine = await member("fitx_pay_day") as Json;
      if (mine.status !== "ok") return reply(({ "signed-out": 401, closed: 403, none: 404, limit: 429 } as Record<string, number>)[mine.status] ?? 409, { error: mine.status });
      await unlock(); const sub = await paystack("GET", `/subscription/${encodeURIComponent(mine.code)}`), card = sub.authorization ?? {};
      if (sub.status !== "active" || !sub.next_payment_date || !card.authorization_code || card.reusable === false) return reply(409, { error: "day-closed" });
      // Paystack prepares a payment three days before it is due, and moving it after that could charge someone twice.
      if (Date.parse(sub.next_payment_date) - Date.now() < 3 * 864e5) return reply(409, { error: "day-soon" });
      const choices = dayChoices(sub.next_payment_date, mine.cents, mine.months, mine.joined);
      if (body.action === "days") return reply(200, { choices, joined: Math.min(28, mine.joined), next: sub.next_payment_date });
      const choice = choices.find(item => item.day === body.day); if (!choice || !choice.days) return reply(400, { error: "invalid" });
      if (body.cents !== choice.cents) return reply(409, { error: "price-changed" });
      const reference = `fitx-${crypto.randomUUID()}`, waiting = () => reply(200, { status: "pending", reference });
      await server("fitx_pay_move", { p_ref: reference, p_live: live, p_uid: mine.uid, p_plan: mine.plan, p_months: mine.months, p_cents: choice.cents, p_days: choice.days, p_to: choice.date, p_from: mine.code });
      const charged = await paystack("POST", "/transaction/charge_authorization", { authorization_code: card.authorization_code, email: sub.customer?.email, amount: String(choice.cents), currency: "ZAR", reference })
        .catch(error => (error as { missing?: boolean }).missing ? { status: "failed" } as Json : null);
      if (charged?.status === "failed") { await server("fitx_pay_move_failed", { p_ref: reference }); return reply(409, { error: "declined" }); }
      if (charged?.paused && charged.authorization_url) return reply(200, { status: "open", reference, url: charged.authorization_url });
      // From here the card may have been charged, so an error must never sound like nothing happened. Paystack's own message finishes it.
      try { const done = await settle(reference); if (!["paid", "again"].includes(done.result)) return waiting(); await follow(done); return reply(200, { status: "paid", reference, next: choice.date }); }
      catch (error) { console.error(error instanceof Error ? error.message : "move failed"); return waiting(); }
    }
    if (body.action === "cancel" || body.action === "card") {
      const uid = body.uid && body.uid !== who.uid ? who.admin && body.action === "cancel" ? String(body.uid) : null : who.uid; if (!uid) return reply(403, { error: "denied" });
      await unlock(); const subs = await server("fitx_pay_subs", { p_uid: uid, p_live: live }) as { code: string; token: string }[];
      if (body.action === "cancel") { await stop(subs); return reply(200, { stopped: subs.length }); }
      if (!subs.length) return reply(404, { error: "none" });
      return reply(200, { url: (await paystack("GET", `/subscription/${encodeURIComponent(subs[0].code)}/manage/link`)).link });
    }
    return reply(400, { error: "invalid" });
  } catch (error) {
    if (error instanceof Refused) return reply(error.status, { error: error.code });
    console.error(error instanceof Error ? error.message : "paystack failed");
    return reply(502, { error: "unavailable" });
  }
}
