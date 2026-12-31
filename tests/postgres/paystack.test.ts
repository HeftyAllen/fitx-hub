import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { dayChoices, handle, priceCents, signature, type Env } from "../../supabase/functions/paystack/handler";
import { parseMonthlyPrice, yearlyPrice } from "../../src/lib/plan-pricing";
import { normalizeAccessConfig } from "../../src/lib/feature-access";
import { priceFor } from "../../src/lib/money";
import { createDatabase, type TestDatabase } from "./harness";

let db: TestDatabase, KEY = "sk_live_test-fixture";
beforeAll(async () => { db = await createDatabase("fitx_paystack_test"); });
afterAll(() => db.close());
const add = (path: string, data: object) => db.pool.query("insert into fitx.docs (path, parent, id, data) values ($1, regexp_replace($1, '/[^/]+$', ''), regexp_replace($1, '^.*/', ''), $2) on conflict (path) do update set data = excluded.data", [path, JSON.stringify(data)]);
const useKey = async (key: string | null) => { KEY = key ?? ""; await db.pool.query("delete from vault.decrypted_secrets where name = 'PAYSTACK_SECRET_KEY'"); if (key) await db.pool.query("insert into vault.decrypted_secrets values ('PAYSTACK_SECRET_KEY', $1)", [key]); };
const access = async (uid = "ann") => (await db.pool.query("select data from fitx.docs where path = $1", [`memberAccess/${uid}`])).rows[0]?.data;
const daysLeft = async (uid = "ann") => ((await access(uid)).expiresAt.$ts / 1000 - Date.now()) / 864e5;
beforeEach(async () => {
  await db.clear(); await db.pool.query("truncate fitx.money, fitx.erased, fitx.pay_plans, fitx.pay_checkouts, fitx.pay_subs"); await db.pool.query("delete from fitx.config where key like 'pay\\_%'"); await useKey("sk_live_test-fixture");
  for (const uid of ["ann", "ben", "boss"]) await add(`users/${uid}`, { name: uid }); await add("admins/boss", { role: "admin" }); await add("siteSettings/access", { membership: { plusPrice: "R120 / month", yearMonths: 9 } });
});

const ORDER = { action: "checkout", plan: "plus", months: 1, once: false, way: "card", cents: 12000, back: "http://localhost:8080/" };
/** What the app would show for this plan right now. */
const shown = async (plan: string, months: number) => priceFor(normalizeAccessConfig((await db.pool.query("select data from fitx.docs where path = 'siteSettings/access'")).rows[0].data), plan as "plus", months);

/** The real server function and database against a pretend Paystack that behaves like theirs. */
function world({ slow = false, refuses = [] as string[], charge = null as null | ((body: any) => [number, any]), again = "success" as "success" | "failed" | "lost" | "late", nextIn = 30 } = {}) {
  const plans: any[] = [], pages = new Map<string, any>(), payments = new Map<string, any>(), subs: any[] = [], calls: string[] = [];
  let clock = Date.now() - 1e6; const customer = (email: string) => ({ id: email.length * 1000 + email.charCodeAt(0), customer_code: `CUS_${email.split("@")[0]}`, email });
  const api = (method: string, path: string, body: any, auth: string): [number, any] => {
    calls.push(`${method} ${path.split("?")[0]}`); if (auth !== `Bearer ${KEY}`) return [401, { status: false }];
    const ok = (data: any): [number, any] => [200, { status: true, data }], [route, query] = path.split("?");
    if (method === "POST" && route === "/plan") { plans.push({ ...body, plan_code: `PLN_${plans.length}` }); return ok(plans.at(-1)); }
    if (route === "/plan") return ok(plans);
    if (route === "/transaction/initialize") { if (body.channels.some((way: string) => refuses.includes(way))) return [400, { status: false }]; pages.set(body.reference, body); return ok({ authorization_url: `https://checkout.paystack.com/${body.reference}`, access_code: `code-${body.reference}` }); }
    if (route === "/charge") {
      const [status, answer] = charge ? charge(body) : body.qr ? [200, { status: true, data: { reference: body.reference, status: "pay_offline", qr_code: "000201", url: "https://files.paystack.co/qr/one.png" } }]
        // Their real answer for Capitec Pay has no "status" of its own.
        : [200, { type: "success", code: "ok", message: "Charge pending", data: { status: "success", timeToLive: 120, transaction: { reference: body.reference } } }];
      if (status === 200) pages.set(answer.data.transaction?.reference ?? answer.data.reference, body); return [status, answer];
    }
    if (route.startsWith("/transaction/verify/")) { const found = payments.get(route.split("/").pop()!) ?? (pages.has(route.split("/").pop()!) ? { status: "abandoned", plan: pages.get(route.split("/").pop()!).plan ?? null } : null); return found ? ok(found) : [404, { status: false }]; }
    if (route === "/transaction/charge_authorization") {
      if (again === "failed") return ok({ status: "failed" }); const who = subs.find(sub => sub.authorization.authorization_code === body.authorization_code).customer; expect(body.email).toBe(who.email);
      const paid = { status: "success", reference: body.reference, amount: Number(body.amount), currency: "ZAR", channel: "card", plan: null, customer: who }; if (again !== "late") payments.set(body.reference, paid); else pages.set(body.reference, body);
      return again === "lost" ? [500, {}] : ok(again === "late" ? { status: "pending" } : paid);
    }
    if (route === "/subscription" && method === "POST") { const like = subs.find(sub => sub.authorization.authorization_code === body.authorization); expect(body.plan).toBe(like.plan.plan_code); subs.push({ ...like, subscription_code: `SUB_${subs.length}`, email_token: `tok${subs.length}`, status: "active", next_payment_date: new Date(body.start_date).toISOString(), createdAt: new Date(clock += 1000).toISOString(), hidden: false }); return ok(subs.at(-1)); }
    if (route === "/subscription") return ok(subs.filter(sub => String(sub.customer.id) === new URLSearchParams(query).get("customer") && !sub.hidden));
    if (route === "/subscription/disable") { const sub = subs.find(item => item.subscription_code === body.code && item.email_token === body.token); if (!sub || sub.status === "non-renewing") return [400, { status: false }]; sub.status = "non-renewing"; return ok({}); }
    if (route.endsWith("/manage/link")) return ok({ link: "https://paystack.com/manage" });
    if (route.startsWith("/subscription/")) { const sub = subs.find(item => item.subscription_code === route.split("/")[2]); return sub ? ok(sub) : [404, { status: false }]; }
    return [404, { status: false }];
  };
  const env: Env = { databaseUrl: "http://db", serviceKey: "service", wait: async () => {}, fetch: (async (input: string, init: RequestInit) => {
    const headers = init.headers as Record<string, string>;
    if (!input.startsWith("http://db")) { const [status, body] = api(init.method!, input.replace("https://api.paystack.co", ""), init.body ? JSON.parse(String(init.body)) : null, headers.Authorization); return Response.json(body, { status }); }
    const name = input.split("/rpc/")[1], args = JSON.parse(String(init.body)), who = headers.Authorization.replace(/^Bearer ?/, "");
    if (who !== "service") return Response.json(await db.call(who || null, name, args));
    const keys = Object.keys(args), { rows } = await db.pool.query(`select public.${name}(${keys.map((key, i) => `${key} => $${i + 1}`).join(", ")}) as value`, Object.values(args));
    return rows[0].value === "" || rows[0].value === undefined ? new Response(null, { status: 204 }) : Response.json(rows[0].value);
  }) as typeof fetch };
  const ask = async (who: string, body: unknown) => { const response = await handle(new Request("http://fn", { method: "POST", headers: { authorization: `Bearer ${who}` }, body: JSON.stringify(body) }), env); return { status: response.status, body: await response.json() }; };
  const tell = async (event: string, data: unknown, secret = KEY) => { const raw = JSON.stringify({ event, data }); return (await handle(new Request("http://fn", { method: "POST", headers: { "x-paystack-signature": await signature(secret, raw) }, body: raw }), env)).status; };
  const pay = (reference: string, change: object = {}) => { const page = pages.get(reference), plan = plans.find(item => item.plan_code === page.plan), who = customer(page.email); payments.set(reference, { status: "success", reference, amount: plan.amount, currency: "ZAR", channel: "card", plan: page.plan, customer: who, ...change });
    subs.push({ subscription_code: `SUB_${subs.length}`, email_token: `tok${subs.length}`, status: "active", customer: who, plan, authorization: { brand: "visa", last4: "4081", authorization_code: `AUTH_${who.customer_code}`, reusable: true }, next_payment_date: new Date(Date.now() + nextIn * 864e5).toISOString(), createdAt: new Date(clock += 1000).toISOString(), hidden: slow }); return subs.at(-1); };
  /** A payment with no plan behind it, so Paystack makes no subscription. */
  const payOnce = (reference: string, channel = "capitec_pay") => { const page = pages.get(reference); payments.set(reference, { status: "success", reference, amount: Number(page.amount), currency: "ZAR", channel, plan: null, customer: customer(page.email) }); };
  const start = async (who: string, plan = "plus", months = 1, once = false, way = "card") => { const answer = await ask(who, { ...ORDER, plan, months, once, way, cents: await shown(plan, months) }); return String(answer.body.url).split("/").pop()!; };
  const renew = (sub: any, reference: string) => { payments.set(reference, { status: "success", reference, amount: sub.plan.amount, currency: "ZAR", channel: "card", plan: sub.plan.plan_code, customer: sub.customer }); return tell("charge.success", { reference }); };
  return { ask, tell, pay, payOnce, start, renew, plans, pages, payments, subs, calls };
}
const mine = (who: string) => db.call(who, "fitx_pay_mine", {}) as Promise<any>;
const book = () => db.call("boss", "fitx_money_list", {}) as Promise<any[]>;

it("charges our own price, opens the plan once paid, and keeps the key to itself", async () => {
  const w = world(), ref = await w.start("ann");
  expect(w.pages.get(ref)).toMatchObject({ amount: "12000", currency: "ZAR", email: "ann@test.dev", callback_url: "http://localhost:8080/" }); expect(w.plans[0]).toMatchObject({ amount: 12000, interval: "monthly", currency: "ZAR" });
  expect((await w.ask("ann", { action: "confirm", reference: ref })).body).toEqual({ status: "failed" }); expect(await access()).toBeUndefined();
  w.pay(ref); const done = await w.ask("ann", { action: "confirm", reference: ref }); expect(done.body).toEqual({ status: "paid" }); expect(JSON.stringify(done)).not.toContain("sk_");
  expect(await access()).toMatchObject({ plan: "plus" }); expect(await daysLeft()).toBeGreaterThan(30); expect(await daysLeft()).toBeLessThan(35);
  expect(await mine("ann")).toMatchObject({ open: true, test: false, sub: { plan: "plus", months: 1, cents: 12000, status: "active", card: "visa ending 4081" } }); expect(JSON.stringify(await mine("ann"))).not.toMatch(/tok|SUB_|CUS_/);
  const before = await access(); await w.tell("charge.success", { reference: ref }); await w.ask("ann", { action: "confirm", reference: ref }); expect(await access()).toEqual(before); expect(await book()).toHaveLength(1);
  expect(await w.start("ben")).toBeTruthy(); expect(w.plans).toHaveLength(1);
});
it("yearly uses the discount, and prices match what the app shows", async () => {
  const w = world(); await w.start("ann", "plus", 12); await w.start("ann", "pro", 1); expect(w.plans.map(p => [p.amount, p.interval])).toEqual([[108000, "annually"], [19900, "monthly"]]);
  for (const text of ["R99 / month", "R1,250.50 / month", "R 80 per month", "R99", "Free", "$5 / month", "R0 / month"]) { const shown = parseMonthlyPrice(text), cents = shown?.symbol === "R" ? Math.round(shown.amount * 100) : null; expect(priceCents({ plusPrice: text }, "plus", 1), text).toBe(cents); expect(priceCents({ plusPrice: text, yearMonths: 9 }, "plus", 12)).toBe(cents && Math.round(yearlyPrice(shown!, 9).amount * 100)); }
  await add("siteSettings/access", { membership: { plusPrice: "Ask us" } }); expect((await w.ask("ann", ORDER)).body.error).toBe("no-price");
});
it("a renewal adds a month to the time left and is counted once", async () => {
  const w = world(), ref = await w.start("ann"), sub = w.pay(ref); await w.tell("charge.success", { reference: ref }); const first = await daysLeft();
  expect(await w.renew(sub, "renewal-1")).toBe(200); expect(await w.renew(sub, "renewal-1")).toBe(200); const added = await daysLeft() - first; expect(added).toBeGreaterThan(27); expect(added).toBeLessThan(32); expect(await book()).toHaveLength(2);
});
it("ignores forged, short, foreign and unknown payments", async () => {
  const w = world(), ref = await w.start("ann"); w.pay(ref, { amount: 100 });
  expect(await w.tell("charge.success", { reference: ref }, "sk_live_someone-else")).toBe(401);
  await w.tell("charge.success", { reference: ref }); w.payments.get(ref).amount = 12000; w.payments.get(ref).currency = "NGN"; await w.tell("charge.success", { reference: ref }); expect(await access()).toBeUndefined();
  w.payments.set("other-shop", { status: "success", reference: "other-shop", amount: 999999, currency: "ZAR", customer: { id: 1, customer_code: "CUS_ann" }, metadata: { uid: "ann", plan: "pro" } }); expect(await w.tell("charge.success", { reference: "other-shop" })).toBe(200); expect(await access()).toBeUndefined(); expect(await book()).toEqual([]);
  expect((await w.ask("ann", { action: "confirm", reference: "../plan" })).status).toBe(400);
});
it("changing plan stops the old subscription, even if messages arrive late or twice", async () => {
  const w = world(), one = await w.start("ann"), old = w.pay(one); await w.tell("charge.success", { reference: one });
  expect((await w.ask("ann", ORDER)).body.error).toBe("already");
  const two = await w.start("ann", "pro"), now = w.pay(two); await w.ask("ann", { action: "confirm", reference: two });
  expect(old.status).toBe("non-renewing"); expect(now.status).toBe("active"); expect(await mine("ann")).toMatchObject({ sub: { plan: "pro", status: "active" } });
  await w.tell("charge.success", { reference: one }); await w.tell("subscription.create", { subscription_code: old.subscription_code }); expect(now.status).toBe("active"); expect((await access()).plan).toBe("pro");
});
it("picks the subscription up from Paystack's message when it is slow to appear", async () => {
  const w = world({ slow: true }), ref = await w.start("ann"), sub = w.pay(ref); await w.ask("ann", { action: "confirm", reference: ref }); expect((await mine("ann")).sub).toBeNull();
  await w.tell("subscription.create", { subscription_code: sub.subscription_code }); expect((await mine("ann")).sub.status).toBe("active");
  sub.status = "attention"; await w.tell("invoice.payment_failed", { subscription: { subscription_code: sub.subscription_code } }); expect((await mine("ann")).sub.status).toBe("attention"); expect((await db.call("boss", "fitx_pay_admin", {}) as any)).toMatchObject({ key: "live", heard: expect.any(String), subs: [{ uid: "ann", status: "attention" }] });
});
it("members stop their own subscription, administrators anyone's, and the paid time stays", async () => {
  const w = world(), ref = await w.start("ann"), sub = w.pay(ref); await w.ask("ann", { action: "confirm", reference: ref }); const before = await access();
  expect((await w.ask("ben", { action: "cancel", uid: "ann" })).status).toBe(403); expect((await w.ask("", { action: "cancel" })).status).toBe(401); expect(sub.status).toBe("active");
  expect((await w.ask("ann", { action: "card" })).body.url).toBe("https://paystack.com/manage"); expect((await w.ask("ben", { action: "card" })).status).toBe(404);
  expect((await w.ask("boss", { action: "cancel", uid: "ann" })).body).toEqual({ stopped: 1 }); expect(sub.status).toBe("non-renewing"); expect(await access()).toEqual(before); expect((await mine("ann")).sub.status).toBe("non-renewing");
  expect((await w.ask("ann", { action: "cancel" })).body).toEqual({ stopped: 0 }); expect(await w.start("ann")).toMatch(/^fitx-/);
});
it("records refunds against the member and never twice", async () => {
  const w = world(), ref = await w.start("ann"); w.pay(ref); await w.tell("charge.success", { reference: ref }); for (let i = 0; i < 2; i++) await w.tell("refund.processed", { transaction_reference: ref, refund_reference: "r1", amount: "5000" }); await w.tell("refund.processed", { transaction_reference: "nobody", amount: 5000 });
  expect((await book()).filter(row => row.kind === "refund")).toMatchObject([{ cents: 5000, name: "ann" }]);
});
it("stops charging someone whose account is gone, but keeps the amount", async () => {
  const w = world(), ref = await w.start("ann"), sub = w.pay(ref); await w.tell("charge.success", { reference: ref }); await db.call("ann", "fitx_erase_member", { p_uid: "ann" });
  expect(await w.renew(sub, "late")).toBe(200); expect(sub.status).toBe("non-renewing"); expect(await access()).toBeUndefined(); expect((await book()).map(row => row.uid)).toEqual([null, null]); expect((await db.pool.query("select count(*)::int n from fitx.pay_subs")).rows[0].n).toBe(0);
});
it("a test key only lets testers pay, and test money leaves the totals when the live key arrives", async () => {
  await useKey("sk_test_fixture"); const w = world(); expect((await w.ask("ann", ORDER)).status).toBe(403); expect(await mine("ann")).toMatchObject({ open: false, test: true });
  await expect(db.call("ann", "fitx_pay_testers", { p_uids: ["ann"] })).rejects.toBeTruthy(); await db.call("boss", "fitx_pay_testers", { p_uids: ["ann"] }); expect(await db.call("boss", "fitx_pay_admin", {})).toMatchObject({ key: "test", testers: ["ann"] });
  const ref = await w.start("ann"); w.pay(ref); await w.ask("ann", { action: "confirm", reference: ref }); expect(await book()).toMatchObject([{ provider: "paystack-test" }]);
  await useKey("sk_live_now-real"); expect(await book()).toEqual([]); expect(await mine("ann")).toMatchObject({ open: true, sub: null }); expect(((await db.call("boss", "fitx_money_summary", {})) as any).paying).toEqual([]);
});
it("says what is missing, and refuses odd requests", async () => {
  await useKey(null); expect(await db.call("boss", "fitx_pay_admin", {})).toMatchObject({ key: "none" }); expect((await world().ask("boss", { action: "check" })).body.error).toBe("not-configured"); await useKey("pk_live_public"); expect(await db.call("boss", "fitx_pay_admin", {})).toMatchObject({ key: "wrong" });
  await useKey(" \"sk_live_fine\" "); KEY = "sk_live_fine"; const w = world(); expect((await w.ask("boss", { action: "check" })).body).toEqual({ live: true }); expect((await w.ask("ann", { action: "check" })).status).toBe(403); KEY = "sk_live_other"; expect((await w.ask("boss", { action: "check" })).body.error).toBe("wrong-key"); KEY = "sk_live_fine";
  for (const change of [{ plan: "gold" }, { once: "yes" }, { once: undefined }, { way: undefined }, { way: "eft" }, { months: 3 }, { back: "https://evil.test/" }, { back: "https://heftyallen.github.io.evil.test/fitx-hub/" }]) expect((await w.ask("ann", { ...ORDER, ...change })).status).toBe(400);
  for (let i = 0; i < 10; i++) await w.start("ben"); expect((await w.ask("ben", ORDER)).status).toBe(429);
  const { rows } = await db.pool.query("select proname from pg_proc p join pg_namespace n on n.oid = pronamespace where nspname = 'public' and proname like 'fitx\\_pay\\_%' and has_function_privilege('anon', p.oid, 'execute') order by 1"); expect(rows.map(row => row.proname)).toEqual(["fitx_pay_admin", "fitx_pay_day", "fitx_pay_mine", "fitx_pay_start", "fitx_pay_testers", "fitx_pay_ways", "fitx_pay_who"]);
});
it("paying once opens the plan for exactly that long, with no renewal", async () => {
  const w = world(), ref = await w.start("ann", "plus", 1, true); expect(w.pages.get(ref)).toMatchObject({ amount: "12000", currency: "ZAR", channels: ["card"] }); expect(w.pages.get(ref).plan).toBeUndefined(); expect(w.plans).toEqual([]);
  expect((await w.ask("ann", { action: "confirm", reference: ref })).body).toEqual({ status: "pending" });
  w.payOnce(ref); expect((await w.ask("ann", { action: "confirm", reference: ref })).body).toEqual({ status: "paid" }); await w.tell("charge.success", { reference: ref });
  expect(await daysLeft()).toBeGreaterThan(27); expect(await daysLeft()).toBeLessThan(31.1); expect((await mine("ann")).sub).toBeNull(); expect(await book()).toMatchObject([{ cents: 12000, method: "capitec_pay", plan: "plus" }]); expect(await book()).toHaveLength(1);
  const first = await daysLeft(), again = await w.start("ann", "plus", 1, true); w.payOnce(again, "eft"); await w.tell("charge.success", { reference: again }); expect(await daysLeft() - first).toBeGreaterThan(27);
});
it("paying once stops renewals from before it, never one started after", async () => {
  const w = world(), one = await w.start("ann"), old = w.pay(one); await w.tell("charge.success", { reference: one }); expect((await mine("ann")).sub.status).toBe("active");
  const two = await w.start("ann", "pro", 1, true); w.payOnce(two); await w.tell("charge.success", { reference: two }); expect(old.status).toBe("non-renewing"); expect((await access()).plan).toBe("pro");
  const three = await w.start("ann", "pro"), later = w.pay(three); later.createdAt = new Date(Date.now() + 1000).toISOString(); await w.tell("charge.success", { reference: three }); await w.tell("charge.success", { reference: two }); await w.ask("ann", { action: "confirm", reference: two }); expect(later.status).toBe("active"); expect((await mine("ann")).sub).toMatchObject({ plan: "pro", status: "active" });
});
it("offers only the ways that are turned on, and only renews with the ones that can", async () => {
  await expect(db.call("ann", "fitx_pay_ways", { p_ways: ["eft"] })).rejects.toBeTruthy(); await expect(db.call("boss", "fitx_pay_ways", { p_ways: ["bitcoin"] })).rejects.toBeTruthy(); expect((await mine("ann")).ways).toHaveLength(5); await db.call("boss", "fitx_pay_ways", { p_ways: ["eft", "apple_pay", "capitec_pay", "eft"] });
  expect((await mine("ann")).ways).toEqual(["apple_pay", "capitec_pay", "eft"]); expect((await db.call("boss", "fitx_pay_admin", {}) as any).ways).toHaveLength(3);
  const w = world(), channels = async (way: string, once: boolean) => w.pages.get(await w.start("ann", "plus", 1, once, way)).channels;
  expect(await channels("card", false)).toEqual(["card"]); expect(await channels("apple_pay", false)).toEqual(["apple_pay", "card"]); expect(await channels("capitec_pay", true)).toEqual(["capitec_pay"]); expect(await channels("eft", true)).toEqual(["eft"]);
  expect((await w.ask("ann", { ...ORDER, once: true, way: "qr" })).body.error).toBe("way-off"); expect((await world({ refuses: ["eft"] }).ask("ann", { ...ORDER, once: true, way: "eft" })).body.error).toBe("way-off");
  await db.call("boss", "fitx_pay_ways", { p_ways: [] }); expect((await mine("ann")).ways).toEqual([]);
});
it("never charges a price other than the one on the screen", async () => {
  // Settings saved when the app first shipped show today's names and prices, so that is what gets charged.
  await add("siteSettings/access", { membership: { plusName: "Plus", plusPrice: "R79 / month", proName: "Pro", proPrice: "R149 / month" } }); expect(await shown("pro", 1)).toBe(19900);
  const w = world(), ref = await w.start("ann", "pro"); expect(w.pages.get(ref).amount).toBe("19900"); expect(w.plans).toMatchObject([{ name: "Premium monthly", amount: 19900 }]); expect(w.pages.get(await w.start("ann", "plus", 12, true)).amount).toBe("99000");
  for (const membership of [{}, { plusName: "Plus", plusPrice: "R79 / month", proName: "Pro", proPrice: "R149 / month", yearMonths: 11 }, { plusName: "Plus", plusPrice: "R79 / month", proName: "Pro", proPrice: "R150 / month" }, { proPrice: "R250 / month" }, { offer: { months: 7, until: "2099-01-31" } }, { offer: { months: 7, until: "2020-01-31" } }, { offer: { months: 11, until: "2099-01-31" } }, { offer: { months: 8, until: "x" } }, { yearMonths: 12, offer: { months: 11, until: "2099-01-31" } }])
    for (const plan of ["plus", "pro"] as const) for (const months of [1, 12] as const) expect(priceCents(membership, plan, months), JSON.stringify([membership, plan, months])).toBe(priceFor(normalizeAccessConfig({ membership }), plan, months));
  // An offer is charged until its last day is over in South Africa, and not a second longer.
  const offer = { plusPrice: "R99 / month", offer: { months: 7, until: "2027-01-31" } }, last = Date.parse("2027-01-31T23:59:59+02:00"); expect(priceCents(offer, "plus", 12, last)).toBe(69300); expect(priceCents(offer, "plus", 12, last + 1000)).toBe(99000); expect(priceCents(offer, "plus", 1, last)).toBe(9900);
  const old = await w.ask("ann", { ...ORDER, plan: "pro", cents: 14900 }); expect(old).toMatchObject({ status: 409, body: { error: "price-changed" } }); expect(w.pages.size).toBe(2);
});
it("someone whose renewal failed can pay again at once, and the failed one stops", async () => {
  const w = world(), one = await w.start("ann"), old = w.pay(one); await w.tell("charge.success", { reference: one }); expect((await w.ask("ann", ORDER)).body.error).toBe("already");
  old.status = "attention"; await w.tell("invoice.payment_failed", { subscription: { subscription_code: old.subscription_code } }); expect((await mine("ann")).sub.status).toBe("attention");
  const two = await w.start("ann"), now = w.pay(two); await w.ask("ann", { action: "confirm", reference: two });
  expect(old.status).toBe("non-renewing"); expect(now.status).toBe("active"); expect((await mine("ann")).sub.status).toBe("active"); expect(await book()).toHaveLength(2);
});
it("asks Capitec directly and opens the plan once it's approved, keeping no number", async () => {
  const w = world(), order = { ...ORDER, once: true, way: "capitec_pay", own: true };
  expect((await w.ask("ann", order)).body.error).toBe("phone"); expect((await w.ask("ann", { ...order, phone: "0112345678" })).body.error).toBe("phone"); expect(w.calls).toEqual([]);
  const { body } = await w.ask("ann", { ...order, phone: "0821234567" }); expect(body).toEqual({ reference: expect.stringMatching(/^fitx-/), seconds: 120 });
  expect(w.pages.get(body.reference)).toMatchObject({ amount: "12000", currency: "ZAR", capitec_pay: { identifier_key: "CELLPHONE", identifier_value: "0821234567" } }); expect(w.calls).toEqual(["POST /charge"]);
  expect((await w.ask("ann", { action: "confirm", reference: body.reference })).body.status).toBe("pending"); expect(await access()).toBeUndefined();
  w.payOnce(body.reference); expect((await w.ask("ann", { action: "confirm", reference: body.reference })).body.status).toBe("paid"); expect((await access()).plan).toBe("plus"); expect(await tellOnce(w, body.reference)).toBe(200); expect(await book()).toHaveLength(1);
  expect(JSON.stringify((await db.pool.query("select to_jsonb(c) as row from fitx.pay_checkouts c")).rows)).not.toContain("0821234567");
});
const tellOnce = (w: ReturnType<typeof world>, reference: string) => w.tell("charge.success", { reference });
it("says why Capitec turned a request away, without trying anything else", async () => {
  for (const [code, error] of [["not_found", "capitec-none"], ["charge_restricted", "capitec-blocked"], ["amount_exceed_limit", "capitec-repeat"]]) {
    const w = world({ charge: () => [400, { status: false, type: "validation_error", code, message: "no" }] }), answer = await w.ask("ann", { ...ORDER, once: true, way: "capitec_pay", own: true, phone: "0821234567" });
    expect(answer).toEqual({ status: 409, body: { error } }); expect(w.calls).toEqual(["POST /charge"]);
  }
});
it("shows the scan code itself, and uses Paystack's window when it can't", async () => {
  const order = { ...ORDER, once: true, way: "qr", own: true }, w = world(), { body } = await w.ask("ann", order); expect(body).toEqual({ reference: expect.stringMatching(/^fitx-/), image: "https://files.paystack.co/qr/one.png" });
  w.payOnce(body.reference, "qr"); await tellOnce(w, body.reference); expect((await access()).plan).toBe("plus");
  const refused = world({ charge: () => [400, { status: false }] }), other = await refused.ask("ben", order); expect(other.body).toMatchObject({ url: expect.any(String), code: expect.any(String) }); expect(refused.calls).toEqual(["POST /charge", "POST /transaction/initialize"]);
  // When it isn't clear whether a request went out, nothing else is started, so nobody is asked twice.
  const unsure = world({ charge: () => [500, {}] }); expect((await unsure.ask("ben", { ...order, way: "capitec_pay", phone: "0821234567" })).body.error).toBe("unavailable"); expect(unsure.calls).toEqual(["POST /charge"]);
});
it("finds the payment even when Paystack uses a reference of its own", async () => {
  const w = world({ charge: () => [200, { type: "success", code: "ok", data: { status: "success", timeToLive: 90, transaction: { reference: "nvh8o4pwtivwkx4" } } }] });
  const { body } = await w.ask("ann", { ...ORDER, once: true, way: "capitec_pay", own: true, phone: "0821234567" }); expect(body).toEqual({ reference: "nvh8o4pwtivwkx4", seconds: 90 });
  w.payOnce(body.reference); expect((await w.ask("ann", { action: "confirm", reference: body.reference })).body.status).toBe("paid"); expect((await access()).plan).toBe("plus");
});
it("works out each renewal day and what the days until then cost", () => {
  // The 24th of January, late enough in the evening that it is still the 24th in South Africa.
  expect(dayChoices("2027-01-24T17:23:00Z", 9900, 1, 24)).toEqual([
    { day: 1, date: "2027-02-01T06:00:00.000Z", days: 8, cents: 2500 }, { day: 15, date: "2027-02-15T06:00:00.000Z", days: 22, cents: 7000 }, { day: 24, date: "2027-01-24T06:00:00.000Z", days: 0, cents: 0 },
    { day: 25, date: "2027-01-25T06:00:00.000Z", days: 1, cents: 300 }, { day: 28, date: "2027-01-28T06:00:00.000Z", days: 4, cents: 1200 }]);
  expect(dayChoices("2027-01-24T22:30:00Z", 9900, 1, 31).map(item => [item.day, item.days])).toEqual([[1, 7], [15, 21], [25, 0], [28, 3]]);
  // A year costs less a day than a month does, across a new year too.
  expect(dayChoices("2027-12-24T10:00:00Z", 199000, 12, 24)[0]).toEqual({ day: 1, date: "2028-01-01T06:00:00.000Z", days: 8, cents: 4300 });
  // The furthest move is just under a month, and never costs more than the month itself.
  expect(dayChoices("2027-02-01T06:00:00Z", 9900, 1, 1).at(-1)).toMatchObject({ day: 28, days: 27, cents: 9500 });
});
const joinedPro = async (w: ReturnType<typeof world>) => { const reference = await w.start("ann"); w.pay(reference); await w.ask("ann", { action: "confirm", reference }); return (await access()).expiresAt.$ts; };
const farthest = (choices: any[]) => choices.reduce((a, b) => b.days > a.days ? b : a);
it("moves the renewal day: charges only the extra days, adds them, and hands over to a new subscription", async () => {
  const w = world(), before = await joinedPro(w), { body } = await w.ask("ann", { action: "days" }), choice = farthest(body.choices);
  expect((await w.ask("ann", { action: "move", day: choice.day, cents: choice.cents - 100 })).body.error).toBe("price-changed"); expect((await w.ask("ann", { action: "move", day: 30, cents: 100 })).body.error).toBe("invalid");
  const done = await w.ask("ann", { action: "move", day: choice.day, cents: choice.cents }); expect(done.body).toMatchObject({ status: "paid", next: choice.date });
  expect((await access()).expiresAt.$ts - before).toBe(choice.days * 864e8); expect(w.subs.map(sub => sub.status)).toEqual(["non-renewing", "active"]);
  expect((await mine("ann")).sub).toMatchObject({ plan: "plus", cents: 12000, status: "active" }); expect(Date.parse((await mine("ann")).sub.next)).toBe(Date.parse(choice.date));
  const [row] = await book(); expect(row).toMatchObject({ kind: "payment", cents: choice.cents, plan: null, months: null }); expect(row.note).toMatch(/extra days?, to renew on the \d+$/);
  // Paystack's own message about the same payment changes nothing, and the next renewal is an ordinary month.
  expect(await w.tell("charge.success", { reference: done.body.reference })).toBe(200); expect(w.subs).toHaveLength(2); expect(await book()).toHaveLength(2);
  const then = (await access()).expiresAt.$ts; await w.renew(w.subs[1], "renewal-1"); expect((await access()).expiresAt.$ts - then).toBeGreaterThan(27 * 864e8); expect((await book())[0]).toMatchObject({ plan: "plus", months: 1, cents: 12000 });
  expect((await w.ask("ann", { action: "cancel" })).body.stopped).toBe(1); expect(w.subs.every(sub => sub.status === "non-renewing")).toBe(true); expect((await w.ask("ann", { action: "days" })).body.error).toBe("none");
});
it("a card that says no changes nothing, and it can be tried again", async () => {
  const w = world({ again: "failed" }), before = await joinedPro(w), choice = farthest((await w.ask("ann", { action: "days" })).body.choices), move = { action: "move", day: choice.day, cents: choice.cents };
  expect((await w.ask("ann", move)).body.error).toBe("declined"); expect((await access()).expiresAt.$ts).toBe(before); expect(w.subs).toHaveLength(1); expect(await book()).toHaveLength(1); expect((await w.ask("ann", move)).body.error).toBe("declined");
});
it("never says nothing happened when the card may have been charged, and finishes when the answer comes", async () => {
  // The charge went through but its answer got lost: looking it up settles it at once.
  const lost = world({ again: "lost" }); await joinedPro(lost); const first = farthest((await lost.ask("ann", { action: "days" })).body.choices); expect((await lost.ask("ann", { action: "move", day: first.day, cents: first.cents })).body.status).toBe("paid"); expect(lost.subs[1].status).toBe("active");
  await db.pool.query("truncate fitx.money, fitx.pay_checkouts, fitx.pay_subs, fitx.pay_plans"); await db.pool.query("delete from fitx.docs where path = 'memberAccess/ann'");
  const late = world({ again: "late" }), before = await joinedPro(late), choice = farthest((await late.ask("ann", { action: "days" })).body.choices), { body } = await late.ask("ann", { action: "move", day: choice.day, cents: choice.cents });
  expect(body.status).toBe("pending"); expect((await late.ask("ann", { action: "days" })).body.error).toBe("moving"); expect((await access()).expiresAt.$ts).toBe(before);
  late.payOnce(body.reference, "card"); await Promise.all([late.tell("charge.success", { reference: body.reference }), late.ask("ann", { action: "confirm", reference: body.reference })]);
  expect(late.subs.filter(sub => sub.status === "active")).toHaveLength(1); expect(late.subs).toHaveLength(2); expect((await access()).expiresAt.$ts - before).toBe(choice.days * 864e8);
});
it("won't move a payment that is about to be taken, or one that isn't renewing", async () => {
  const soon = world({ nextIn: 2 }); await joinedPro(soon); expect((await soon.ask("ann", { action: "days" })).body.error).toBe("day-soon"); expect((await soon.ask("ben", { action: "days" })).body.error).toBe("none"); expect((await soon.ask("", { action: "days" })).body.error).toBe("signed-out");
});
