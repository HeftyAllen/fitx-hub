/**
 * Recipes and exercises without giving anyone the keys. Only the requests listed here are possible, and only for a
 * signed-in member whose plan includes them. The database checks that, along with the daily limits.
 */
export interface Env { databaseUrl: string; serviceKey: string; fetch: typeof fetch }
type Service = "recipes" | "exercises";
interface Upstream { service: Service; key: string; url: string; headers?: Record<string, string> }

const text = (value: unknown, max = 80) => typeof value === "string" ? value.trim().slice(0, max) : "";
const whole = (value: unknown, min: number, max: number) => { const n = Math.round(Number(value)); return value !== undefined && value !== "" && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : undefined; };
const RECIPES = "https://api.spoonacular.com", EXERCISES = "https://exercisedb.p.rapidapi.com";

export function upstream(body: Record<string, unknown>, now = Date.now()): Upstream | null {
  const recipes = (path: string, params: Record<string, string>): Upstream => {
    const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== "").sort(([a], [b]) => a < b ? -1 : 1)).toString();
    return { service: "recipes", key: `${path}?${query}`, url: `${RECIPES}${path}?${query}` };
  };
  // The service changes its picture links once a day, so a shared copy is only used for six hours.
  const exercises = (path: string): Upstream => ({ service: "exercises", key: `${path}#${Math.floor(now / 216e5)}`, url: `${EXERCISES}${path}` });
  switch (body.action) {
    case "recipes.search": {
      const optional: Record<string, string> = {};
      for (const name of ["diet", "cuisine", "type", "intolerances"]) optional[name] = text(body[name]);
      for (const name of ["maxCalories", "maxReadyTime", "minProtein", "maxFat", "minCalories"]) optional[name] = String(whole(body[name], 0, 5000) ?? "");
      return recipes("/recipes/complexSearch", { ...optional, query: text(body.query), number: String(whole(body.number, 1, 60) ?? 24), sort: body.sort === "healthiness" ? "healthiness" : "popularity",
        addRecipeNutrition: "true", instructionsRequired: "true", ...(body.ingredients === true ? { fillIngredients: "true" } : {}) });
    }
    case "recipes.get": { const id = whole(body.id, 1, 1e9); return id ? recipes(`/recipes/${id}/information`, { includeNutrition: "true" }) : null; }
    case "exercises.name": case "exercises.bodyPart": case "exercises.equipment": {
      const value = text(body.value).toLowerCase();
      return value ? exercises(`/exercises/${String(body.action).split(".")[1]}/${encodeURIComponent(value)}?limit=400`) : null;
    }
    case "exercises.bodyParts": return exercises("/exercises/bodyPartList");
    default: return null;
  }
}

const NUTRIENTS = new Set(["Calories", "Protein", "Carbohydrates", "Fat", "Fiber", "Sugar", "Sodium", "Saturated Fat", "Cholesterol"]);
/** A search answer is several MB as sent. Only what the app shows is kept. */
export function trim(service: Service, data: any) {
  if (service !== "recipes" || !Array.isArray(data?.results)) return data;
  return { totalResults: data.totalResults, results: data.results.map((recipe: any) => ({
    id: recipe.id, title: recipe.title, image: recipe.image, imageType: recipe.imageType, readyInMinutes: recipe.readyInMinutes, servings: recipe.servings,
    sourceUrl: recipe.sourceUrl, diets: recipe.diets, dishTypes: recipe.dishTypes, cuisines: recipe.cuisines, healthScore: recipe.healthScore, vegetarian: recipe.vegetarian, vegan: recipe.vegan, glutenFree: recipe.glutenFree,
    nutrition: { nutrients: (recipe.nutrition?.nutrients ?? []).filter((item: any) => NUTRIENTS.has(item.name)).map(({ name, amount, unit }: any) => ({ name, amount, unit })) },
    ...(recipe.extendedIngredients ? { extendedIngredients: recipe.extendedIngredients.map((item: any) => ({ name: item.nameClean || item.name, aisle: item.aisle, amount: item.amount, unit: item.unit, measures: { metric: item.measures?.metric } })) } : {}),
  })) };
}

/** What the service says is left. Recipes start again at midnight UTC; exercises say when, in seconds. */
export function quota(service: Service, headers: Headers, now = Date.now()) {
  const read = (name: string) => { const text = headers.get(name), n = Number(text); return text === null || text === "" || !Number.isFinite(n) ? null : n; };
  if (service === "recipes") { const used = read("x-api-quota-used"), left = read("x-api-quota-left"); return used === null || left === null ? null : { p_service: service, p_used: used, p_allowance: used + Math.max(0, left), p_resets_in: Math.ceil((864e5 - now % 864e5) / 1000) }; }
  const all = read("x-ratelimit-requests-limit"), left = read("x-ratelimit-requests-remaining"); return !all || left === null ? null : { p_service: service, p_used: Math.max(0, all - left), p_allowance: all, p_resets_in: Math.ceil(read("x-ratelimit-requests-reset") ?? 3600) };
}

const HEADERS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" } });

export async function handle(request: Request, env: Env): Promise<Response> {
  if (request.method === "OPTIONS") return new Response("ok", { headers: HEADERS });
  if (request.method !== "POST") return reply(405, { error: "invalid" });
  const body = await request.json().catch(() => null), target = body && typeof body === "object" ? upstream(body) : null;
  if (!target) return reply(400, { error: "invalid" });
  const authorization = request.headers.get("authorization") ?? "", apikey = request.headers.get("apikey") ?? "";
  const call = (name: string, args: unknown, headers: Record<string, string>) => env.fetch(`${env.databaseUrl}/rest/v1/rpc/${name}`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(args) });
  const server = { Authorization: `Bearer ${env.serviceKey}`, apikey: env.serviceKey };
  try {
    // The database reads the member's own sign-in, so nobody can ask in someone else's name.
    const opened = await call("fitx_catalog_open", { p_service: target.service, p_key: target.key }, { Authorization: authorization, apikey });
    if (!opened.ok) return reply(opened.status === 401 || opened.status === 403 ? 401 : 502, { error: opened.status === 401 || opened.status === 403 ? "signed-out" : "unavailable" });
    const answer = await opened.json();
    if (answer.status === "cached") return reply(200, { data: answer.data });
    if (answer.status !== "open") return reply(({ "signed-out": 401, denied: 403, limit: 429 } as Record<string, number>)[answer.status] ?? 400, { error: answer.status });
    // Kept encrypted in the database, where only this function may read it.
    const saved = await call("fitx_catalog_key", { p_service: target.service }, server), secret = saved.ok ? await saved.json() : null;
    if (typeof secret !== "string" || !secret) return reply(503, { error: "not-configured" });
    const response = await env.fetch(target.url, { headers: target.service === "recipes" ? { "x-api-key": secret } : { "X-RapidAPI-Key": secret, "X-RapidAPI-Host": "exercisedb.p.rapidapi.com" } });
    const left = quota(target.service, response.headers); if (left) await call("fitx_catalog_quota", left, server).catch(() => {});
    if (!response.ok) { console.error(`${target.service} answered ${response.status}`); return reply(response.status === 402 || response.status === 429 ? 429 : 502, { error: response.status === 402 || response.status === 429 ? "limit" : "unavailable" }); }
    const data = trim(target.service, await response.json());
    // The recipe service does not allow copies of its answers, so only exercises are kept.
    if (target.service === "exercises") await call("fitx_catalog_save", { p_service: target.service, p_key: target.key, p_data: data }, server).catch(() => {});
    return reply(200, { data });
  } catch (error) {
    console.error(error instanceof Error ? error.message : "catalog failed");
    return reply(502, { error: "unavailable" });
  }
}
