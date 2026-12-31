import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Fingerprint } from "lucide-react";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useBrand } from "@/contexts/SiteSettingsContext";
import logoMark from "@/assets/logo-mark.svg";
import { lockWord, openLock, readLock, seen, shouldLock } from "@/lib/app-lock";
import { previewing } from "@/lib/preview";

/** Never locks in the middle of these: a run would lose its place, and nobody wants to unlock between sets. */
const BUSY = ["/run/live", "/workout-session"];

export default function AppLock({ children }: { children: ReactNode }) {
  const { user, loading, logout } = useAuth(), uid = user?.uid ?? null, { pathname } = useLocation(), brand = useBrand(logoMark);
  const [locked, setLocked] = useState(false), [started, setStarted] = useState(false), [wrong, setWrong] = useState(false), [asking, setAsking] = useState(false), signedOut = useRef(false), path = useRef(pathname), button = useRef<HTMLButtonElement>(null), door = useRef<HTMLElement>(null); path.current = pathname;
  // Decided while rendering, so not even one frame of someone's day shows before the lock does.
  const [checked, setChecked] = useState<string | null>(null);
  if (uid && checked !== uid) { setChecked(uid); if (signedOut.current) { seen(uid); setLocked(false); setStarted(true); } else { const lock = !previewing && shouldLock(uid); setLocked(lock); setStarted(!lock); } }
  if (!uid && checked) { setChecked(null); setLocked(false); }
  useEffect(() => { if (!loading && !uid) signedOut.current = true; }, [loading, uid]);

  useEffect(() => {
    if (!uid || locked) return; seen(uid);
    const look = () => { if (document.visibilityState === "hidden") { seen(uid); return; } if (readLock(uid) && shouldLock(uid) && !BUSY.includes(path.current)) { setWrong(false); setLocked(true); } else seen(uid); };
    const beat = window.setInterval(() => { if (document.visibilityState === "visible") seen(uid); }, 20_000); document.addEventListener("visibilitychange", look);
    return () => { window.clearInterval(beat); document.removeEventListener("visibilitychange", look); };
  }, [uid, locked]);

  const open = useCallback(async () => { if (!uid) return; setAsking(true); setWrong(false); try { await openLock(uid); setLocked(false); setStarted(true); } catch { setWrong(true); } finally { setAsking(false); } }, [uid]);
  // An open window closes itself when something outside it is touched. The lock isn't part of the page, so it keeps those touches to itself.
  useEffect(() => { const box = door.current; if (!locked || !box) return; const mine = (event: Event) => event.stopPropagation(), kinds = ["pointerdown", "mousedown", "touchstart", "focusin", "focusout"]; for (const kind of kinds) box.addEventListener(kind, mine); button.current?.focus(); return () => { for (const kind of kinds) box.removeEventListener(kind, mine); }; }, [locked]);

  const covered = locked && !!uid;
  return <>
    {/* Once the app is running it stays underneath, so whatever was being typed is still there after unlocking. */}
    {(!covered || started) && <div style={{ display: covered ? "none" : "contents" }}>{children}</div>}
    {covered && createPortal(<main ref={door} className="member-shell app-lock" aria-label="Kilojoy is locked"><img src={brand.logo} alt="" /><h1>Welcome back</h1><p>{wrong ? "That didn't work. Try again, or sign out and back in." : `Use your ${lockWord()} to open ${brand.name}.`}</p>
      <button ref={button} type="button" className="member-action large" disabled={asking} onClick={() => void open()}><Fingerprint size={21} aria-hidden="true" />{asking ? "Waiting for you" : "Unlock"}</button><button type="button" className="app-lock-out" onClick={() => void logout()}>Sign out</button></main>, document.body)}
  </>;
}
