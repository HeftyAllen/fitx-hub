// Stands in for Supabase during the browser tests: the same three functions over HTTP, plus live updates.
import { createServer } from "node:http";
import { readdirSync, readFileSync } from "node:fs";
import pg from "pg";
const base = { host: process.env.PGHOST || "127.0.0.1", port: Number(process.env.PGPORT || 5432), user: process.env.PGUSER || "postgres" }, database = "fitx_e2e";
const root = new pg.Client({ ...base, database: "postgres" }); await root.connect();
await root.query(`drop database if exists ${database} with (force)`); await root.query(`create database ${database}`); await root.end();
const pool = new pg.Pool({ ...base, database, max: 20 });
await pool.query(readFileSync("tests/postgres/setup.sql", "utf8"));
for (const file of readdirSync("supabase/migrations").filter(file => file.includes("_fitx_")).sort()) await pool.query(readFileSync(`supabase/migrations/${file}`, "utf8"));
await pool.query("update fitx.config set value = 'demo-fitx-workspaces' where key = 'firebase_project'");
const ears = new Set(), listener = new pg.Client({ ...base, database }); await listener.connect(); await listener.query("listen realtime");
listener.on("notification", message => ears.forEach(res => res.write(`data: ${message.payload}\n\n`)));
const JSONB = new Set(["filters", "ordering", "after_values", "writes", "p_details"]);
createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost"); res.setHeader("Access-Control-Allow-Origin", "*"); res.setHeader("Access-Control-Allow-Headers", "*");
  if (req.method === "OPTIONS") return res.end();
  if (url.pathname === "/events") {
    res.writeHead(200, { "Content-Type": "text/event-stream" }); res.write(":ok\n\n"); ears.add(res); req.on("close", () => ears.delete(res)); return;
  }
  const name = url.pathname.split("/").pop(); if (!/^fitx_[a-z_]+$/.test(name)) { res.writeHead(404); return res.end("{}"); }
  // A page that closes halfway through sending leaves half a request behind.
  let body = ""; try { for await (const chunk of req) body += chunk; JSON.parse(body); } catch { res.writeHead(400); return res.end("{}"); }
  // The Auth emulator does not sign its tokens; on the real service Supabase checks the signature first.
  const token = req.headers.authorization?.slice(7), claims = token ? Buffer.from(token.split(".")[1], "base64url").toString() : '{"role":"anon"}';
  const args = JSON.parse(body), keys = Object.keys(args), db = await pool.connect(); res.setHeader("Content-Type", "application/json");
  try {
    await db.query("begin"); await db.query("set local role anon"); await db.query("select set_config('request.jwt.claims', $1, true)", [claims]);
    const { rows, fields } = await db.query(`select public.${name}(${keys.map((key, i) => `${key} => $${i + 1}${JSONB.has(key) ? "::jsonb" : ""}`)}) as value`, keys.map(key => JSONB.has(key) && args[key] !== null ? JSON.stringify(args[key]) : args[key]));
    await db.query("commit");
    // Like the real service: a function that returns nothing answers 204 with no body.
    if (fields[0].dataTypeID === 2278) { res.writeHead(204); return res.end(); }
    res.end(JSON.stringify(rows[0].value));
  } catch (error) { await db.query("rollback").catch(() => {}); if (!/^FX/.test(error.code)) console.error(name, error.message); res.writeHead(400); res.end(JSON.stringify({ code: error.code, message: error.message })); } finally { db.release(); }
}).listen(55433, "127.0.0.1", () => console.log("ready"));
