import { deleteToken, getMessaging, getToken, isSupported, onMessage } from "firebase/messaging";
import { auth } from "@/lib/firebase";
import { supabase } from "@/integrations/supabase/client";
import { DEFAULT_BRAND } from "@/lib/site-settings";
import { APP_BASE, appAsset } from "@/lib/app-paths";

const appId = import.meta.env.VITE_LOVABLE_CONNECTOR_FIREBASE_MESSAGING_APP_ID;
const vapidKey = import.meta.env.VITE_LOVABLE_CONNECTOR_FIREBASE_MESSAGING_VAPID_KEY;
const firebaseConfig = {
  apiKey: import.meta.env.VITE_LOVABLE_CONNECTOR_FIREBASE_MESSAGING_WEB_API_KEY,
  projectId: import.meta.env.VITE_LOVABLE_CONNECTOR_FIREBASE_MESSAGING_PROJECT_ID,
  appId,
  messagingSenderId: appId?.split(":")[1] ?? "",
};
const TOKEN_KEY = "fitx-push-token";

export type PushStatus = "checking" | "ready" | "enabled" | "denied" | "unsupported" | "open-in-new-tab" | "not-configured";
export type PushPreferences = Record<string, boolean>;

function configured() {
  return Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && appId && vapidKey && firebaseConfig.messagingSenderId);
}

async function invoke(action: "register" | "unregister" | "preferences", token: string, preferences?: PushPreferences) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in to manage push notifications.");
  const idToken = await user.getIdToken();
  const { data, error } = await supabase.functions.invoke("push-register", {
    body: { idToken, action, token, preferences },
  });
  if (error) throw new Error(error.message);
  if (!data?.ok) throw new Error(data?.error || "Push setup failed");
}

export function getPushStatus(): PushStatus {
  if (!configured()) return "not-configured";
  if (!("Notification" in window) || !("serviceWorker" in navigator)) return "unsupported";
  if (window.top !== window.self) return "open-in-new-tab";
  if (Notification.permission === "denied") return "denied";
  return localStorage.getItem(TOKEN_KEY) ? "enabled" : "ready";
}

/** The browser refuses a push subscription until the background script is running. */
async function started(registration: ServiceWorkerRegistration) {
  const worker = registration.installing ?? registration.waiting;
  if (!worker) return;
  worker.postMessage({ type: "FITX_ACTIVATE" });
  await new Promise<void>((resolve, reject) => {
    const check = () => {
      if (worker.state === "activated") resolve();
      else if (worker.state === "redundant") reject(new Error("The background script stopped while starting."));
    };
    worker.addEventListener("statechange", check);
    setTimeout(() => reject(new Error("The background script took too long to start.")), 15_000);
    check();
  });
}

export async function enablePush(preferences: PushPreferences): Promise<PushStatus> {
  if (!configured()) return "not-configured";
  if (!("Notification" in window) || !(await isSupported())) return "unsupported";
  if (window.top !== window.self) return "open-in-new-tab";
  const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (permission !== "granted") return "denied";

  let token: string;
  try {
    const query = new URLSearchParams(firebaseConfig).toString();
    const registration = await navigator.serviceWorker.register(`${appAsset("firebase-messaging-sw.js")}?${query}`, { scope: APP_BASE });
    await started(registration);
    token = await getToken(getMessaging(), { vapidKey, serviceWorkerRegistration: registration });
  } catch (error) {
    console.error("[push] setup failed", error);
    throw new Error("Notifications could not be turned on for this device. Refresh the page and try again.");
  }
  if (!token) return "denied";
  await invoke("register", token, preferences);
  localStorage.setItem(TOKEN_KEY, token);
  return "enabled";
}

export async function disablePush() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) return;
  try { await invoke("unregister", token); } finally {
    try { if (await isSupported()) await deleteToken(getMessaging()); } catch { /* best effort */ }
    localStorage.removeItem(TOKEN_KEY);
  }
}

export async function syncPushPreferences(preferences: PushPreferences) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) await invoke("preferences", token, preferences);
}

export function listenForForegroundPush(handler: (title: string, body: string) => void, fallbackTitle = DEFAULT_BRAND) {
  if (!configured()) return () => undefined;
  let unsubscribe = () => undefined;
  let disposed = false;
  isSupported().then((supported) => {
    if (supported && !disposed) unsubscribe = onMessage(getMessaging(), (payload) => {
      handler(payload.notification?.title ?? fallbackTitle, payload.notification?.body ?? "You have a new notification");
    });
  });
  return () => { disposed = true; unsubscribe(); };
}

export async function unregisterPushBeforeSignOut() {
  try { await disablePush(); } catch (error) { console.warn("[push] cleanup failed", error); }
}
