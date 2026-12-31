import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useBrand } from "@/contexts/SiteSettingsContext";
import LiveBell, { type BellHandle } from "@/components/LiveBell";
import { curtain } from "@/lib/curtain";
import { lockWord, openLock, readLock, seen, shouldLock } from "@/lib/app-lock";
import { previewing } from "@/lib/preview";

/** Never locks in the middle of these: a run would lose its place, and nobody wants to unlock between sets. */
const BUSY = ["/run/live", "/workout-session"];

/** lucide's fingerprint, line by line, so each one can be drawn. */
const LINES = ["M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4", "M14 13.12c0 2.38 0 6.38-1 8.88", "M17.29 21.02c.12-.6.43-2.3.5-3.02", "M2 12a10 10 0 0 1 18-6", "M2 16h.01", "M21.8 16c.2-2 .131-5.354 0-6", "M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2", "M8.65 22c.21-.66.45-1.32.57-2", "M9 6.8a6 6 0 0 1 9 5.2v2"];
const FingerLines = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{LINES.map((d, i) => <path key={d} d={d} pathLength={1} style={{ "--i": i } as CSSProperties} />)}</svg>;

export default function AppLock({ children }: { children: ReactNode }) {
  const { user, loading, logout } = useAuth(), uid = user?.uid ?? null, { pathname } = useLocation(), brand = useBrand(), bell = useRef<BellHandle>(null);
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

  const open = useCallback(async () => { if (!uid) return; setAsking(true); setWrong(false); try { await openLock(uid); curtain()?.show("unlock", bell.current?.rect()); setLocked(false); setStarted(true); } catch { setWrong(true); bell.current?.no(); } finally { setAsking(false); } }, [uid]);
  // An open window closes itself when something outside it is touched. The lock isn't part of the page, so it keeps those touches to itself.
  useEffect(() => { const box = door.current; if (!locked || !box) return; const mine = (event: Event) => event.stopPropagation(), kinds = ["pointerdown", "mousedown", "touchstart", "focusin", "focusout"]; for (const kind of kinds) box.addEventListener(kind, mine); button.current?.focus(); return () => { for (const kind of kinds) box.removeEventListener(kind, mine); }; }, [locked]);

  const covered = locked && !!uid;
  return <>
    {/* Once the app is running it stays underneath, so whatever was being typed is still there after unlocking. */}
    {(!covered || started) && <div style={{ display: covered ? "none" : "contents" }}>{children}</div>}
    {covered && createPortal(<main ref={door} className={`member-shell app-lock ${asking ? "is-asking" : wrong ? "is-wrong" : ""}`} aria-label="Kilojoy is locked"><LiveBell ref={bell} draw={false} /><h1>Welcome back</h1><p>{wrong ? "That didn't work. Try again, or sign out and back in." : `Use your ${lockWord()} to open ${brand.name}.`}</p>
      <button ref={button} type="button" className="lock-touch" disabled={asking} onClick={() => void open()}><span className="lock-pad"><FingerLines /></span>{asking ? "Waiting for you" : "Unlock"}</button><button type="button" className="app-lock-out" onClick={() => void logout()}>Sign out</button></main>, document.body)}
  </>;
}
