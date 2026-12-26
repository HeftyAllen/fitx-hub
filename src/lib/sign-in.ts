import { FacebookAuthProvider, GoogleAuthProvider, OAuthProvider, isSignInWithEmailLink, type Auth, type AuthProvider } from "firebase/auth";
import type { SiteSettings } from "@/lib/site-settings";

export type Way = "google" | "apple" | "facebook" | "microsoft";
/** Google is always there. The others show once the owner has set them up in Firebase and switched them on in Brand studio. */
export const WAYS: Record<Way, { label: string; providerId: string; setting?: "signInApple" | "signInFacebook" | "signInMicrosoft"; make: () => AuthProvider }> = {
  google: { label: "Google", providerId: "google.com", make: () => new GoogleAuthProvider().setCustomParameters({ prompt: "select_account" }) as AuthProvider },
  apple: { label: "Apple", providerId: "apple.com", setting: "signInApple", make: () => { const apple = new OAuthProvider("apple.com"); apple.addScope("email"); apple.addScope("name"); return apple; } },
  facebook: { label: "Facebook", providerId: "facebook.com", setting: "signInFacebook", make: () => new FacebookAuthProvider() },
  microsoft: { label: "Microsoft", providerId: "microsoft.com", setting: "signInMicrosoft", make: () => new OAuthProvider("microsoft.com").setCustomParameters({ prompt: "select_account" }) as AuthProvider },
};
export const waysOn = (settings: SiteSettings) => (Object.keys(WAYS) as Way[]).filter(way => { const { setting } = WAYS[way]; return !setting || settings[setting]; });
export const wayOf = (providerId: string) => (Object.keys(WAYS) as Way[]).find(way => WAYS[way].providerId === providerId);

/* Which way worked last time on this device, so nobody makes a second account by picking another button. */
const LAST = "fitx-last-way";
export type LastWay = Way | "password" | "link";
export const rememberWay = (way: LastWay) => { try { localStorage.setItem(LAST, way); } catch { /* It's only a hint. */ } };
export const lastWay = (): LastWay | null => { try { return localStorage.getItem(LAST) as LastWay | null; } catch { return null; } };

/* The emailed link comes back to the front of the app, whatever route it is on, so the address is kept from the moment the app loads. */
const opened = typeof window === "undefined" ? "" : window.location.href, WAITING = "fitx-link-email";
let used = false;
export const linkAddress = () => opened;
export const openedFromLink = (auth: Auth) => !used && !!opened && isSignInWithEmailLink(auth, opened);
export const waitForLink = (email: string) => { try { localStorage.setItem(WAITING, email); } catch { /* They will be asked for it instead. */ } };
export const linkEmail = () => { try { return localStorage.getItem(WAITING) ?? ""; } catch { return ""; } };
/** A link works once. Takes it out of the address bar as well, so a refresh doesn't try it again. */
export function finishedLink() {
  used = true; try { localStorage.removeItem(WAITING); } catch { /* nothing was kept */ }
  const url = new URL(window.location.href); for (const key of ["apiKey", "oobCode", "mode", "lang", "tenantId", "signin", "continueUrl"]) url.searchParams.delete(key);
  window.history.replaceState(window.history.state, "", url);
}
