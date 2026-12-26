import { auth } from "./firebase";

const URL = import.meta.env.VITE_FITX_DB_URL as string | undefined, KEY = import.meta.env.VITE_FITX_DB_KEY as string | undefined;
/** `limit` means today's allowance is used up, `denied` that the plan does not include it. */
export class CatalogError extends Error { constructor(public code: string) { super(code === "limit" ? "DAILY_LIMIT_REACHED" : code); } }

async function post(path: string, body: unknown) {
  const user = auth.currentUser;
  if (!user) throw new CatalogError("signed-out");
  if (!URL || !KEY) throw new CatalogError("not-configured");
  const send = async (fresh: boolean) => fetch(`${URL}${path}`, { method: "POST", headers: { "Content-Type": "application/json", apikey: KEY, Authorization: `Bearer ${await user.getIdToken(fresh)}` }, body: JSON.stringify(body) });
  let response = await send(false);
  if (response.status === 401) response = await send(true);
  return response;
}
/** Asks our own server function for recipes or exercises. The keys for those services never reach the browser. */
export async function catalog<T>(action: string, params: Record<string, unknown> = {}): Promise<T> {
  const response = await post("/functions/v1/catalog", { ...params, action });
  const answer = await response.json().catch(() => ({})) as { data?: T; error?: string };
  if (!response.ok || answer.data === undefined) throw new CatalogError(answer.error ?? "unavailable");
  return answer.data;
}
export type CatalogUsage = Record<"recipes" | "exercises", { used: number; limit: number; /** What the service itself last said. */ real?: { used: number; allowance: number; resetsAt: number } }>;
export async function catalogUsage(): Promise<CatalogUsage> {
  const response = await post("/rest/v1/rpc/fitx_catalog_usage", {});
  if (!response.ok) throw new CatalogError("unavailable");
  return response.json();
}
