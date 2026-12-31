import { useEffect, useState } from "react";
import { Fingerprint, Loader2 } from "lucide-react";
import { toast } from "sonner";
import WayIcon from "@/components/auth/WayIcon";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/contexts/AuthContext";
import { useSiteSettings } from "@/contexts/SiteSettingsContext";
import { canLock, dropLock, lockWord, makeLock, readLock, setWait, WAITS } from "@/lib/app-lock";
import { authErrorMessage } from "@/lib/auth-errors";
import { WAYS, waysOn, type Way } from "@/lib/sign-in";

const row = "flex w-full min-w-0 items-start gap-3 px-4 py-4 sm:px-5", icon = "shrink-0 rounded-xl bg-secondary p-2.5";

/** Opening the app with a fingerprint or a face, on this device only. */
export function LockRow() {
  const { user, userProfile } = useAuth(), uid = user?.uid ?? "", [able, setAble] = useState<boolean | null>(null), [lock, setLock] = useState(() => readLock(uid)), [busy, setBusy] = useState(false), word = lockWord();
  useEffect(() => { void canLock().then(setAble); }, []);
  if (!uid || able === null || (!able && !lock)) return null;
  const flip = async (on: boolean) => {
    if (!on) { dropLock(uid); setLock(null); toast.success("Kilojoy opens without a check now"); return; }
    setBusy(true); try { await makeLock(uid, userProfile?.name || user?.email || "Kilojoy member"); setLock(readLock(uid)); toast.success("Done. Kilojoy checks it's you when it opens."); }
    catch { toast.error(`That didn't work. Check that ${word} is set up on this device, then try again.`); } finally { setBusy(false); }
  };
  return <div className={row}><div className={icon}><Fingerprint size={17} className="text-muted-foreground" /></div><div className="min-w-0 flex-1"><label htmlFor="app-lock" className="text-sm font-medium leading-snug">Open with {word}</label><p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">You stay signed in, and this device checks it's you. Your {/Hello/.test(word) ? "face, finger or PIN" : "face or finger"} never leaves it.</p>
    {lock && <label className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">Ask me<select value={lock.after} onChange={event => { setWait(uid, Number(event.target.value)); setLock(readLock(uid)); }} className="h-11 rounded-xl border border-border bg-secondary px-3 text-base">{WAITS.map(([ms, label]) => <option key={ms} value={ms}>{label.toLowerCase()}</option>)}</select></label>}</div>
    {busy ? <Loader2 size={18} className="mt-1 animate-spin" aria-label="Waiting for this device" /> : <Switch id="app-lock" checked={!!lock} onCheckedChange={on => void flip(on)} />}</div>;
}

/** Google and the rest on one account, so any of them opens the same journey. */
export default function SignInWays() {
  const { user, connect, disconnect } = useAuth(), settings = useSiteSettings(), [busy, setBusy] = useState<Way | null>(null); if (!user) return null;
  const has = (way: Way) => user.providerData.some(item => item.providerId === WAYS[way].providerId), ways = (Object.keys(WAYS) as Way[]).filter(way => has(way) || waysOn(settings).includes(way));
  const change = async (way: Way) => { setBusy(way); const { label } = WAYS[way];
    try { if (has(way)) { await disconnect(way); toast.success(`${label} is no longer connected`); } else { await connect(way); toast.success(`You can sign in with ${label} now`); } }
    catch (error) { const code = (error as { code?: string }).code; if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") toast.error(code === "auth/credential-already-in-use" || code === "auth/email-already-in-use" ? `That ${label} account already has its own Kilojoy account.` : code === "auth/popup-blocked" ? "Allow pop-ups for Kilojoy, then try again." : authErrorMessage(error, `${label} couldn't be changed. Please try again.`)); }
    finally { setBusy(null); } };
  return <>{ways.map(way => <div key={way} className={`${row} items-center`}><div className={icon}><WayIcon way={way} size={17} /></div><div className="min-w-0 flex-1"><p className="text-sm font-medium leading-snug">{WAYS[way].label}</p><p className="mt-0.5 truncate text-[13px] text-muted-foreground">{has(way) ? user.providerData.find(item => item.providerId === WAYS[way].providerId)?.email ?? "Connected" : "Not connected"}</p></div>
    {(!has(way) || user.providerData.length > 1) && <button type="button" disabled={!!busy} aria-label={`${has(way) ? "Disconnect" : "Connect"} ${WAYS[way].label}`} onClick={() => void change(way)} className="min-h-11 shrink-0 px-2 text-sm font-semibold text-primary disabled:opacity-50">{busy === way ? "Waiting" : has(way) ? "Disconnect" : "Connect"}</button>}</div>)}</>;
}
