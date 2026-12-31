import type { FirebaseApp } from "firebase/app";
import { browserLocalPersistence, browserPopupRedirectResolver, browserSessionPersistence, getAuth, indexedDBLocalPersistence, initializeAuth, type Auth, type User } from "firebase/auth";

/** The only answers that mean a session is really over: the password changed, or the account was blocked or removed. */
const ENDED = new Set(["auth/user-token-expired", "auth/user-disabled", "auth/user-not-found", "auth/invalid-user-token"]);
export const sessionEnded = (error: unknown) => ENDED.has((error as { code?: string })?.code ?? "");

type Restoring = { reloadAndSetCurrentUserOrClear?: (user: User) => Promise<void>; directlySetCurrentUser?: (user: User | null) => Promise<void> };

/**
 * When a page opens, Firebase checks the saved sign-in and drops it on any error except a lost connection: a busy
 * server or a proxy's error page signed people out. Only a real "this session is over" may do that. Anything else
 * keeps the person signed in, and the next request finds out whether they still are.
 */
export function keepSession(auth: Auth) {
  const inside = auth as unknown as Restoring;
  if (typeof inside.reloadAndSetCurrentUserOrClear !== "function" || typeof inside.directlySetCurrentUser !== "function") return;
  inside.reloadAndSetCurrentUserOrClear = async user => {
    try { await user.reload(); } catch (error) {
      if (sessionEnded(error)) return inside.directlySetCurrentUser!(null);
      console.warn("[auth] could not check the saved sign-in, keeping it", (error as { code?: string })?.code);
    }
    return inside.directlySetCurrentUser!(user);
  };
}

/**
 * Firebase normally keeps the sign-in in IndexedDB. Browsers empty that without asking when a device is nearly full,
 * which signed people out in the middle of using Kilojoy. Local storage is left alone, so it goes first. A sign-in saved
 * the old way is moved across the next time Kilojoy opens.
 */
export function openAuth(app: FirebaseApp): Auth {
  // The server tests load this file too, where there is no browser storage.
  if (typeof window === "undefined") return getAuth(app);
  const auth = initializeAuth(app, {
    persistence: [browserLocalPersistence, indexedDBLocalPersistence, browserSessionPersistence],
    popupRedirectResolver: browserPopupRedirectResolver,
  });
  keepSession(auth);
  return auth;
}

/** Asks the browser not to empty Kilojoy's storage, where workouts wait until they are sent. Firefox would show a question, so it isn't asked there. */
export async function protectStorage() {
  try {
    if (/firefox/i.test(navigator.userAgent) || !navigator.storage?.persist || await navigator.storage.persisted()) return;
    await navigator.storage.persist();
  } catch { /* the browser decides, and Kilojoy works either way */ }
}
