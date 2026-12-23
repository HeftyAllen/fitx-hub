import type { FirebaseApp } from "firebase/app";
import { onIdTokenChanged, type Auth } from "firebase/auth";
import { createClient, type RealtimeChannel } from "@supabase/supabase-js";
import { DataClient, type Transport } from "./client";
import { browserPersistence } from "./persistence";
import { permissionMirror } from "./permission-mirror";
import { DataError } from "./values";

const URL = import.meta.env.VITE_FITX_DB_URL as string | undefined;
const KEY = import.meta.env.VITE_FITX_DB_KEY as string | undefined;
const E2E = import.meta.env.MODE === "e2e";
const CODES: Record<string, string> = { FX403: "permission-denied", FX404: "not-found", FX409: "aborted", FX400: "invalid-argument" };

function httpTransport(auth: Auth, url: string, key: string): Transport {
  const send = async (name: string, args: Record<string, unknown>, fresh: boolean) => fetch(`${url}/rest/v1/rpc/${name}`, {
    method: "POST", body: JSON.stringify(args), signal: AbortSignal.timeout(20_000),
    headers: { "Content-Type": "application/json", apikey: key, ...(auth.currentUser ? { Authorization: `Bearer ${await auth.currentUser.getIdToken(fresh)}` } : {}) },
  });
  // Listening needs no sign-in: channel names are secret and messages only say "look again".
  const live = E2E ? null : createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, storageKey: "fitx-live" } });
  let events: EventSource | undefined;
  return {
    async rpc(name, args) {
      let response = await send(name, args, false);
      if (response.status === 401) response = await send(name, args, true);
      if (response.ok) return response.json();
      const body = await response.json().catch(() => ({})) as { code?: string; message?: string };
      if (body.code && CODES[body.code]) throw new DataError(CODES[body.code], body.code === "FX403" ? "Missing or insufficient permissions." : body.message ?? "The change could not be saved.");
      if (response.status === 401) throw new DataError("unauthenticated", "Your session could not be verified. Sign in again.");
      // Anything else is a passing fault, so the caller treats it like a lost connection and tries again.
      throw new Error(`Database ${response.status}: ${body.message ?? ""}`);
    },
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
  const mirror = E2E ? undefined : permissionMirror(app, auth);
  const client = new DataClient(httpTransport(auth, URL, KEY), typeof indexedDB === "undefined" ? undefined : browserPersistence(), mirror?.saved);
  onIdTokenChanged(auth, user => { void client.setUser(user?.uid ?? null); if (user) mirror?.retry(); });
  window.addEventListener("online", () => client.resync());
  window.addEventListener("pagehide", () => client.saveNow());
  let hidden = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { hidden = Date.now(); client.saveNow(); } else if (Date.now() - hidden > 15_000) client.resync();
  });
  return client;
}
