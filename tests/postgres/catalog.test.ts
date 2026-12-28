import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { handle, quota, upstream, type Env } from "../../supabase/functions/catalog/handler";
import { createDatabase, type TestDatabase } from "./harness";

let db: TestDatabase;
beforeAll(async () => { db = await createDatabase("fitx_catalog_test"); await db.pool.query("insert into vault.decrypted_secrets values ('SPOONACULAR_KEY', 'recipe-secret'), ('RAPIDAPI_KEY', 'exercise-secret')"); });
afterAll(() => db.close());
beforeEach(async () => { await db.clear(); await db.pool.query("truncate fitx.catalog_cache, fitx.catalog_usage, fitx.catalog_quota"); await db.pool.query("update fitx.config set value = case key when 'catalog_member_limit' then '60' when 'catalog_recipes_member_limit' then '8' when 'catalog_recipes_limit' then '140' else '400' end where key like 'catalog_%'"); await db.pool.query("insert into fitx.docs (path, parent, id, data) values ('users/ann','users','ann','{}'), ('users/bob','users','bob','{}'), ('users/boss','users','boss','{}'), ('admins/boss','admins','boss','{\"role\":\"admin\"}')"); });

/** The real server function and the real database, with only the outside service pretended. */
function setup(outside: () => Response = () => Response.json({ results: [{ id: 1, title: "Soup", summary: "x".repeat(5000), nutrition: { nutrients: [{ name: "Calories", amount: 200 }, { name: "Zinc", amount: 1 }] } }] })) {
  const asked: { url: string; headers: Record<string, string> }[] = [];
  const env: Env = { databaseUrl: "http://db", serviceKey: "service", fetch: (async (input: string, init: RequestInit) => {
    const headers = init.headers as Record<string, string>;
    if (!input.startsWith("http://db")) { asked.push({ url: input, headers }); return outside(); }
    const name = input.split("/rpc/")[1], args = JSON.parse(String(init.body)), who = headers.Authorization.replace(/^Bearer ?/, "");
    if (name === "fitx_catalog_save") { expect(who).toBe("service"); await db.pool.query("select public.fitx_catalog_save($1,$2,$3)", [args.p_service, args.p_key, JSON.stringify(args.p_data)]); return new Response(null, { status: 204 }); }
    if (name === "fitx_catalog_key") { expect(who).toBe("service"); return Response.json((await db.pool.query("select public.fitx_catalog_key($1) as key", [args.p_service])).rows[0].key); }
    if (name === "fitx_catalog_quota") { expect(who).toBe("service"); await db.pool.query("select public.fitx_catalog_quota($1,$2,$3,$4)", [args.p_service, args.p_used, args.p_allowance, args.p_resets_in]); return new Response(null, { status: 204 }); }
    return Response.json(await db.call(who || null, name, args));
  }) as typeof fetch };
  const ask = async (who: string, body: unknown) => { const response = await handle(new Request("http://fn", { method: "POST", headers: { authorization: `Bearer ${who}` }, body: JSON.stringify(body) }), env); return { status: response.status, body: await response.json(), raw: response }; };
  return { ask, asked, env };
}
const plans = (features: object) => db.pool.query("insert into fitx.docs (path, parent, id, data) values ('siteSettings/access','siteSettings','access',$1)", [JSON.stringify({ features })]);

it("asks for exercises once and shares the answer, keeps no copy of recipes, and never sends a key back", async () => {
  const { ask, asked } = setup(), search = { action: "recipes.search", query: "soup" }, move = { action: "exercises.name", value: "squat" };
  const one = await ask("ann", move); expect((await ask("bob", move)).body).toEqual(one.body); expect(asked).toHaveLength(1); asked.length = 0;
  const first = await ask("ann", search); expect(first.status).toBe(200); await ask("bob", search); expect(asked).toHaveLength(2); expect((await db.pool.query("select count(*)::int n from fitx.catalog_cache where key like 'recipes:%'")).rows[0].n).toBe(0);
  expect(asked[0].headers["x-api-key"]).toBe("recipe-secret"); expect(asked[0].url).not.toContain("secret"); expect(JSON.stringify(first.body)).not.toContain("secret");
  expect(first.body.data.results[0]).not.toHaveProperty("summary"); expect(first.body.data.results[0].nutrition.nutrients).toHaveLength(1);
});
it("refuses people who are signed out, suspended or not on the plan, before asking the service", async () => {
  await plans({ recipes: { mode: "premium", requiredPlan: "plus" }, mealPlanner: { mode: "premium", requiredPlan: "plus" } });
  const { ask, asked } = setup(), search = { action: "recipes.search", query: "x" };
  expect((await ask("", search)).status).toBe(401); expect((await ask("ann", search)).status).toBe(403); expect(asked).toHaveLength(0);
  await db.pool.query("insert into fitx.docs (path, parent, id, data) values ('memberAccess/ann','memberAccess','ann', jsonb_build_object('plan','free','features','[]'::jsonb,'expiresAt',null,'trialStartedAt',fitx.ts(now())))");
  expect((await ask("ann", search)).status).toBe(200); expect((await ask("boss", { ...search, query: "y" })).status).toBe(200);
  expect((await ask("bob", { action: "exercises.name", value: "squat" })).status).toBe(200);
});
it("stops one person, and the whole app, at the daily limit", async () => {
  await db.pool.query("update fitx.config set value = '2' where key = 'catalog_recipes_member_limit'"); await db.pool.query("update fitx.config set value = '3' where key = 'catalog_recipes_limit'");
  const { ask } = setup(), get = (id: number) => ({ action: "recipes.get", id });
  expect((await ask("ann", get(1))).status).toBe(200); expect((await ask("ann", get(2))).status).toBe(200); expect((await ask("ann", get(3))).status).toBe(429);
  expect((await ask("bob", get(4))).status).toBe(200); expect((await ask("bob", get(5))).status).toBe(429);
  expect(await db.call("boss", "fitx_catalog_usage", {})).toEqual({ recipes: { used: 3, limit: 3 }, exercises: { used: 0, limit: 400 } });
  await expect(db.call("ann", "fitx_catalog_usage", {})).rejects.toBeTruthy();
});
it("follows the allowance the service itself reports, and stops before it is overrun", async () => {
  const says = (used: string, left: string) => () => Response.json({ results: [] }, { headers: { "x-api-quota-used": used, "x-api-quota-left": left } }), get = (id: number) => ({ action: "recipes.get", id });
  expect((await setup(says("48.16", "1.84")).ask("ann", get(1))).status).toBe(200);
  expect((await db.call("boss", "fitx_catalog_usage", {}) as any).recipes).toMatchObject({ used: 1, limit: 140, real: { used: 48.16, allowance: 50 } });
  expect((await setup(says("50", "0")).ask("bob", get(2))).status).toBe(200);
  const after = setup(); expect((await after.ask("ann", get(3))).status).toBe(429); expect(after.asked).toHaveLength(0);
  expect((await after.ask("ann", { action: "exercises.name", value: "squat" })).status).toBe(200);
  await db.pool.query("update fitx.catalog_quota set resets_at = now() - interval '1 minute'"); expect((await after.ask("ann", get(3))).status).toBe(200);
  expect((await db.call("boss", "fitx_catalog_usage", {}) as any).recipes.real).toBeUndefined();
  expect(quota("exercises", new Headers({ "x-ratelimit-requests-limit": "2000", "x-ratelimit-requests-remaining": "1990", "x-ratelimit-requests-reset": "86400" }))).toEqual({ p_service: "exercises", p_used: 10, p_allowance: 2000, p_resets_in: 86400 });
  expect(quota("recipes", new Headers())).toBeNull(); expect(quota("exercises", new Headers({ "x-ratelimit-requests-limit": "x" }))).toBeNull();
  const { rows } = await db.pool.query("select has_function_privilege('authenticated','public.fitx_catalog_quota(text,numeric,numeric,integer)','execute') f, has_table_privilege('anon','fitx.catalog_quota','select') t"); expect(rows[0]).toEqual({ f: false, t: false });
});
it("only makes the requests it knows, and says so when a key is missing or the service is down", async () => {
  for (const body of [{}, { action: "recipes.get", id: "1/../../x" }, { action: "https://evil.test" }, { action: "exercises.name", value: "" }]) expect(upstream(body)).toBeNull();
  expect(upstream({ action: "exercises.name", value: "../../admin?x=1" })!.url).toBe("https://exercisedb.p.rapidapi.com/exercises/name/..%2F..%2Fadmin%3Fx%3D1?limit=400");
  const at = (hour: number) => upstream({ action: "exercises.name", value: "squat" }, Date.UTC(2026, 11, 24, hour))!.key; expect(at(1)).toBe(at(5)); expect(at(5)).not.toBe(at(7));
  expect(upstream({ action: "recipes.search", query: "a&apiKey=1", number: 9999 })!.url).toMatch(/query=a%26apiKey%3D1/);
  await db.pool.query("delete from vault.decrypted_secrets where name = 'SPOONACULAR_KEY'"); expect((await setup().ask("ann", { action: "recipes.get", id: 9 })).body).toEqual({ error: "not-configured" });
  await db.pool.query("insert into vault.decrypted_secrets values ('SPOONACULAR_KEY', ' \"recipe-secret\" ')");
  expect((await setup(() => new Response("", { status: 402 })).ask("ann", { action: "recipes.get", id: 10 })).status).toBe(429);
  expect((await setup(() => new Response("", { status: 500 })).ask("ann", { action: "recipes.get", id: 11 })).status).toBe(502);
});
it("keeps the shared copy and the usage table out of members' reach", async () => {
  const { rows } = await db.pool.query("select has_function_privilege('authenticated','public.fitx_catalog_save(text,text,jsonb)','execute') save, has_function_privilege('anon','public.fitx_catalog_save(text,text,jsonb)','execute') save_anon, has_function_privilege('authenticated','public.fitx_catalog_key(text)','execute') key, has_function_privilege('anon','public.fitx_catalog_key(text)','execute') key_anon, has_table_privilege('authenticated','fitx.catalog_cache','select') cache, has_table_privilege('anon','fitx.catalog_usage','select') usage");
  expect(rows[0]).toEqual({ save: false, save_anon: false, key: false, key_anon: false, cache: false, usage: false });
});
