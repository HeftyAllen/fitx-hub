import pg from "pg";
import { readdirSync, readFileSync } from "node:fs";
import { DataClient, type Persistence, type Transport } from "@/lib/data/client";
import { applyWrite, DataError, type Write, type WireMap } from "@/lib/data/values";

/** Runs the real migrations in a throwaway local database and talks to it the way the live app does. */
const base = { host: process.env.PGHOST || "127.0.0.1", port: Number(process.env.PGPORT || 5432), user: process.env.PGUSER || "postgres" };
const CODES: Record<string, string> = { FX403: "permission-denied", FX404: "not-found", FX409: "aborted", FX400: "invalid-argument" };
export const issuer = "https://securetoken.google.com/fit-x-journey";

export async function createDatabase(name: string, fresh = true) {
  if (fresh) {
  const root = new pg.Client({ ...base, database: "postgres" }); await root.connect();
  await root.query(`drop database if exists ${name} with (force)`); await root.query(`create database ${name}`); await root.end();
  }
  const pool = new pg.Pool({ ...base, database: name, max: 12 });
  if (fresh) {
  await pool.query(readFileSync("tests/postgres/setup.sql", "utf8"));
  for (const file of readdirSync("supabase/migrations").filter(file => file.includes("_fitx_")).sort()) await pool.query(readFileSync(`supabase/migrations/${file}`, "utf8"));
  }
  const ears = new Map<string, Set<() => void>>();
  const listener = new pg.Client({ ...base, database: name }); await listener.connect(); await listener.query("listen realtime");
  listener.on("notification", message => ears.get(message.payload || "")?.forEach(call => call()));

  async function call(uid: string | null, name: string, args: Record<string, unknown>, claims?: object) {
    const db = await pool.connect();
    try {
      await db.query("begin"); await db.query("set local role anon");
      await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims ?? (uid ? { iss: issuer, sub: uid, email: `${uid}@test.dev` } : { role: "anon" }))]);
      const keys = Object.keys(args), json = new Set(["still_there", "filters", "ordering", "after_values", "writes", "rows"]);
      const result = await db.query(`select public.${name}(${keys.map((key, i) => `${key} => $${i + 1}${json.has(key) ? "::jsonb" : ""}`).join(", ")}) as value`,
        keys.map(key => json.has(key) && args[key] !== null && typeof args[key] !== "string" ? JSON.stringify(args[key]) : args[key]));
      await db.query("commit");
      return result.rows[0].value;
    } catch (error) {
      await db.query("rollback").catch(() => {});
      const code = (error as { code?: string }).code ?? "";
      throw CODES[code] ? new DataError(CODES[code], (error as Error).message) : new DataError("internal", `${code} ${(error as Error).message}`);
    } finally { db.release(); }
  }
  /** `wire.up = false` behaves like a dropped connection. */
  function transport(uid: string | null, wire: { up: boolean; calls?: string[]; delay?: number } = { up: true }, iss = issuer): Transport {
    return {
      rpc: async (name, args) => {
        if (!wire.up) throw new Error("network down");
        wire.calls?.push(name);
        if (wire.delay) await new Promise(resolve => setTimeout(resolve, wire.delay));
        return call(uid, name, args, uid ? { iss, sub: uid } : undefined);
      },
      subscribe: (channel, onChange, onJoined) => {
        const hear = () => { if (wire.up) onChange(); };
        ears.set(channel, (ears.get(channel) ?? new Set()).add(hear)); setTimeout(onJoined, 1);
        return () => { ears.get(channel)?.delete(hear); };
      },
    };
  }
  const clients: DataClient[] = [];
  async function client(uid: string | null, options: { wire?: { up: boolean; calls?: string[]; delay?: number }; persistence?: Persistence } = {}) {
    const made = new DataClient(transport(uid, options.wire), options.persistence); clients.push(made); await made.setUser(uid); return made;
  }
  function clientNow(uid: string | null, iss = issuer) { const made = new DataClient(transport(uid, undefined, iss)); clients.push(made); void made.setUser(uid); return made; }
  /** Skips the access rules, for preparing test data. */
  function trusted() {
    const made = new DataClient({
      subscribe: () => () => {},
      rpc: async <T,>(name: string, args: Record<string, unknown>) => {
        if (name === "fitx_get") return Promise.all((args.paths as string[]).map(async path => { const { rows } = await pool.query("select data, version from fitx.docs where path = $1", [path]); return { path, data: rows[0]?.data ?? null, version: rows[0] ? Number(rows[0].version) : null, channel: "" }; })) as T;
        if (name === "fitx_query") return { channel: "", docs: (await pool.query("select id, version, data from fitx.docs where parent = $1 order by id", [args.parent])).rows.map(row => [row.id, Number(row.version), row.data]) } as T;
        const docs = [];
        for (const write of args.writes as Write[]) {
          const { rows } = await pool.query("select data from fitx.docs where path = $1", [write.path]);
          const next = applyWrite((rows[0]?.data as WireMap) ?? null, JSON.parse(JSON.stringify(write).replaceAll('{"$now":true}', JSON.stringify({ $ts: Date.now() * 1000 }))));
          const cut = write.path.lastIndexOf("/");
          if (next) await pool.query("insert into fitx.docs (path, parent, id, data) values ($1,$2,$3,$4) on conflict (path) do update set data = excluded.data, version = nextval('fitx.version_seq')", [write.path, write.path.slice(0, cut), write.path.slice(cut + 1), next]);
          else await pool.query("delete from fitx.docs where path = $1", [write.path]);
          docs.push({ path: write.path, data: next, version: 0 });
        }
        return { docs } as T;
      },
    });
    clients.push(made); void made.setUser("trusted"); return made;
  }
  return {
    pool, call, client, clientNow, trusted,
    clear: () => pool.query("truncate fitx.docs, fitx.applied_commits, fitx.moved"),
    close: async () => { clients.forEach(item => item.closeAll()); await listener.end(); await pool.end(); },
  };
}
export type TestDatabase = Awaited<ReturnType<typeof createDatabase>>;
