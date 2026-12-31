/**
 * Opening Kilojoy with a fingerprint, a face or the device's own PIN.
 *
 * The person stays signed in and the device checks who is holding it, the way banking apps do. The check happens on the
 * device and nothing about it is sent anywhere, so it keeps out someone who picks up an unlocked phone. It isn't a second
 * password for the account: signing out and in again always works, and takes the lock off.
 */
export interface AppLock { id: string; /** Milliseconds away before it locks. */ after: number }
export const WAITS: [number, string][] = [[0, "Every time"], [60_000, "After a minute away"], [900_000, "After 15 minutes away"]];
const key = (uid: string) => `fitx-lock:${uid}`, seenKey = (uid: string) => `fitx-lock-seen:${uid}`;
const toText = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))), toBytes = (text: string) => Uint8Array.from(atob(text), letter => letter.charCodeAt(0));
export function readLock(uid: string): AppLock | null { try { const lock = JSON.parse(localStorage.getItem(key(uid)) ?? "null"); return lock && typeof lock.id === "string" && Number.isFinite(lock.after) ? lock : null; } catch { return null; } }
export function dropLock(uid: string) { try { localStorage.removeItem(key(uid)); sessionStorage.removeItem(seenKey(uid)); } catch { /* there was none */ } }
export function setWait(uid: string, after: number) { const lock = readLock(uid); if (lock) localStorage.setItem(key(uid), JSON.stringify({ ...lock, after })); }

/** The last moment this window was open and unlocked. It lives as long as the window does, so a fresh start always asks. */
export const seen = (uid: string, at = Date.now()) => { try { sessionStorage.setItem(seenKey(uid), String(at)); } catch { /* Then it asks more often, never less. */ } };
export function shouldLock(uid: string, now = Date.now()) {
  const lock = readLock(uid); if (!lock) return false; let last = NaN; try { last = Number(sessionStorage.getItem(seenKey(uid)) ?? NaN); } catch { /* asks */ }
  // A clock set back would otherwise keep it open for hours.
  return !(last <= now + 5000 && now - last <= lock.after);
}

export async function canLock() { try { return typeof PublicKeyCredential !== "undefined" && window.isSecureContext && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch { return false; } }
const random = () => crypto.getRandomValues(new Uint8Array(32));
/** The device says in its answer whether it really checked the person, not only that a button was pressed. */
const VERIFIED = 0x04;
export async function makeLock(uid: string, name: string, after = 60_000) {
  const made = await navigator.credentials.create({ publicKey: { challenge: random(), rp: { name: "Kilojoy app lock" }, user: { id: random(), name, displayName: name }, pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }], authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" }, attestation: "none", timeout: 60_000 } }) as PublicKeyCredential | null;
  if (!made) throw new Error("not made");
  localStorage.setItem(key(uid), JSON.stringify({ id: toText(made.rawId), after } satisfies AppLock)); seen(uid);
}
export async function openLock(uid: string) {
  const lock = readLock(uid); if (!lock) return; const challenge = random();
  const answer = await navigator.credentials.get({ publicKey: { challenge, allowCredentials: [{ type: "public-key", id: toBytes(lock.id), transports: ["internal"] }], userVerification: "required", timeout: 60_000 } }) as PublicKeyCredential | null;
  const reply = answer?.response as AuthenticatorAssertionResponse | undefined; if (!answer || !reply || toText(answer.rawId) !== lock.id || !(new Uint8Array(reply.authenticatorData)[32] & VERIFIED)) throw new Error("not checked");
  const asked = JSON.parse(new TextDecoder().decode(reply.clientDataJSON)).challenge as string; if (asked !== btoa(String.fromCharCode(...challenge)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")) throw new Error("not checked");
  seen(uid);
}
/** What this device calls it. */
export const lockWord = (agent = typeof navigator === "undefined" ? "" : navigator.userAgent) => /iPhone|iPad/i.test(agent) ? "Face ID or Touch ID" : /Android/i.test(agent) ? "fingerprint or face" : /Windows/i.test(agent) ? "Windows Hello" : /Mac/i.test(agent) ? "Touch ID" : "fingerprint or face";
