import type { FirebaseApp } from "firebase/app";
import { onIdTokenChanged, type Auth } from "firebase/auth";
import { createClient, type RealtimeChannel } from "@supabase/supabase-js";
import { DataClient, type Transport } from "./client";
import { bringOwnData } from "./move";
import { browserPersistence } from "./persistence";
import { permissionMirror } from "./permission-mirror";
import { DataError } from "./values";

const URL = import.meta.env.VITE_FITX_DB_URL as string | undefined;
const KEY = import.meta.env.VITE_FITX_DB_KEY as string | undefined;
const E2E = import.meta.env.MODE === "e2e";
const CODES: Record<string, string> = { FX403: "permission-denied", FX404: "not-found", FX409: "aborted", FX400: "invalid-argument" };

/** Calls one of the database functions as the person who is signed in. */
export function databaseCall(auth: Auth, url = URL, key = KEY) {
  if (!url || !key) throw new Error("VITE_FITX_DB_URL and VITE_FITX_DB_KEY are needed for the PostgreSQL backend.");
  const send = async (name: string, args: Record<string, unknown>, fresh: boolean) => fetch(`${url}/rest/v1/rpc/${name}`, {
    method: "POST", body: JSON.stringify(args), signal: AbortSignal.timeout(20_000),
    headers: { "Content-Type": "application/json", apikey: key, ...(auth.currentUser ? { Authorization: `Bearer ${await auth.currentUser.getIdToken(fresh)}` } : {}) },
  });
  return async (name: string, args: Record<string, unknown>): Promise<unknown> => {
    let response = await send(name, args, false);
    if (response.status === 401) response = await send(name, args, true);
    // Functions with nothing to say answer 204 with an empty body, which isn't JSON.
    if (response.ok) return response.status === 204 ? null : response.json();
    const body = await response.json().catch(() => ({})) as { code?: string; message?: string };
    if (body.code && CODES[body.code]) throw new DataError(CODES[body.code], body.code === "FX403" ? "Missing or insufficient permissions." : body.message ?? "The change could not be saved.");
    if (response.status === 401) throw new DataError("unauthenticated", "Your session could not be verified. Sign in again.");
    // Anything else is a passing fault, so the caller treats it like a lost connection and tries again.
    throw new Error(`Database ${response.status}: ${body.message ?? ""}`);
  };
}

function httpTransport(url: string, key: string, call: ReturnType<typeof databaseCall>): Transport {
  // Listening needs no sign-in: channel names are secret and messages only say "look again".
  const live = E2E ? null : createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, storageKey: "fitx-live" } });
  let events: EventSource | undefined;
  return {
    rpc: <T,>(name: string, args: Record<string, unknown>) => call(name, args) as Promise<T>,
    subscribe(name, onChange, onJoined) {
      if (!live) {
        // Browser tests have one shared stream that names each changed channel.
        events ??= new EventSource(`${url}/events`);
        const hear = (event: MessageEvent) => { if (event.data === name) onChange(); };
        events.addEventListener("message", hear);
        if (events.readyState === EventSource.OPEN) setTimeout(onJoined); else events.addEventListener("open", onJoined, { once: true });
        return () => events?.removeEventListener("message", hear);
      }
      const channel: RealtimeChannel = live.channel(name).on("broadcast", { event: "change" }, onChange)
        .subscribe(status => { if (status === "SUBSCRIBED") onJoined(); });
      return () => { void live.removeChannel(channel); };
    },
  };
}

export function createLiveClient(app: FirebaseApp, auth: Auth) {
  if (!URL || !KEY) throw new Error("VITE_FITX_DB_URL and VITE_FITX_DB_KEY are needed for the PostgreSQL backend.");
  const call = databaseCall(auth);
  const mirror = E2E ? undefined : permissionMirror(app, auth);
  const client = new DataClient(httpTransport(URL, KEY, call), typeof indexedDB === "undefined" ? undefined : browserPersistence(), mirror?.saved);
  let current: string | null | undefined;
  onIdTokenChanged(auth, user => {
    const uid = user?.uid ?? null;
    if (user) mirror?.retry();
    if (uid === current) return;
    current = uid;
    const enter = () => { if (current === uid) void client.setUser(uid); };
    if (!uid || E2E || !navigator.onLine) { enter(); return; }
    // Bringing records across takes a moment. Anything the app does meanwhile waits for it rather than being refused.
    client.hold();
    const own = bringOwnData(async () => (await import("firebase/firestore")).getFirestore(app), uid, call).catch(error => console.warn("[data] own records not brought across yet", error));
    void Promise.race([own, new Promise(resolve => setTimeout(resolve, 15_000))]).then(enter);
  });
  // If live messages ever fail, nobody stays out of date for long. Unchanged records are not sent again.
  setInterval(() => { if (!document.hidden && navigator.onLine) client.resync(); }, 120_000);
  window.addEventListener("online", () => client.resync());
  window.addEventListener("pagehide", () => client.saveNow());
  let hidden = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { hidden = Date.now(); client.saveNow(); } else if (Date.now() - hidden > 15_000) client.resync();
  });
  return client;
}
