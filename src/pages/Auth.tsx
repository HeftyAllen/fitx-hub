import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useBrand, useSiteSettings } from "@/contexts/SiteSettingsContext";
import { ArrowLeft, Check, Eye, EyeOff, Mail } from "lucide-react";
import WayIcon from "@/components/auth/WayIcon";
import { auth } from "@/lib/firebase";
import { lastWay, linkEmail, openedFromLink, WAYS, waysOn, type Way } from "@/lib/sign-in";
import { logActivity } from "@/lib/activity";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { allAvailableFeaturesFree, trialName, TRIAL_DAYS } from "@/lib/feature-access";
import { inApp } from "@/lib/in-app";
import { authErrorMessage } from "@/lib/auth-errors";
import { safeReturnPath } from "@/lib/return-path";
import { waitingInvitation } from "@/lib/coach-codes";
import { BrandName, BuiltBy } from "@/components/BrandName";
import LiveBell, { type BellHandle } from "@/components/LiveBell";
import { curtain } from "@/lib/curtain";
import "./auth.css";

const MIN_PASSWORD = 6; // Firebase Auth's minimum
const FIELD = "h-12 w-full rounded-xl border border-input bg-secondary px-4 text-base text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-primary";

export default function Auth() {
  const brand = useBrand();
  const settings = useSiteSettings(), { config } = useFeatureAccess();
  const [searchParams] = useSearchParams();
  const [isSignUp, setIsSignUp] = useState(searchParams.get("signup") === "true");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  // "link" asks where to send a sign-in link, and "confirm" asks who opened one on a different device.
  const [mode, setMode] = useState<"credentials" | "reset" | "link" | "confirm">(() => openedFromLink(auth) && !linkEmail() ? "confirm" : "credentials"), [last] = useState(lastWay), arrived = useRef(false);
  const bell = useRef<BellHandle>(null), [typing, setTyping] = useState(false);
  useEffect(() => bell.current?.play("land"), []);
  useEffect(() => { if (error) bell.current?.play("no"); }, [error]);
  // The bell does a rep each time a field is filled in well enough.
  const reps = Number(/^\S+@\S+\.\S\S/.test(email.trim())) + Number(password.length >= MIN_PASSWORD), done = useRef(reps);
  useEffect(() => { if (reps > done.current) bell.current?.play("hop"); done.current = reps; }, [reps]);
  const spot = useRef<DOMRect | null>(null); if (loading) spot.current = bell.current?.rect() ?? spot.current;
  /** They're in: the bell leaves the page and brings them to the app. Signing in usually takes this page away before we hear it worked, so then the bell leaves with it. */
  const going = useRef<"in" | "new" | null>(null), enter = () => { if (going.current) curtain()?.show(going.current, bell.current?.rect() ?? spot.current); going.current = null; };
  useLayoutEffect(() => () => { if (going.current) curtain()?.show(going.current, spot.current); going.current = null; }, []);
  const returning = safeReturnPath(searchParams.get("next"));
  const { signIn, signUp, signInWith, sendLink, finishLink, sendReset } = useAuth(), ways = waysOn(settings);
  // AuthRedirect and DashboardGate route once the profile and role are ready.
  // A late submit callback must not navigate away from the user's next screen.

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (isSignUp) {
        if (!settings.signupEnabled) throw new Error("Registration is currently paused. Existing members can sign in.");
        going.current = "new"; await signUp(email.trim(), password); enter();
        logActivity("auth.signup", { email });
      } else {
        going.current = "in"; await signIn(email.trim(), password); enter();
        logActivity("auth.login", { email });
      }
    } catch (err: any) {
      setError(authErrorMessage(err));
    } finally {
      going.current = null; setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setNotice("");
    if (!email.trim()) { setError("Enter your email first"); return; }
    setLoading(true);
    try {
      await sendReset(email);
      setNotice(`We've sent a reset link to ${email.trim()}. Check your inbox (and spam folder).`);
    } catch (err: any) {
      const code = err?.code || "";
      if (code === "auth/user-not-found") {
        // Don't confirm whether an account exists.
        setNotice(`We've sent a reset link to ${email.trim()}. Check your inbox (and spam folder).`);
      } else if (code === "auth/invalid-email") {
        setError("That email doesn't look right");
      } else if (code === "auth/too-many-requests") {
        setError("Too many attempts — please wait a few minutes and try again");
      } else {
        setError(authErrorMessage(err, "We couldn't send the reset email. Check your connection and try again."));
      }
    } finally {
      setLoading(false);
    }
  };


  const handleWay = async (way: Way) => {
    setError(""); setNotice("");
    setLoading(true);
    try {
      going.current = "in"; if (await signInWith(way)) { enter(); logActivity("auth.login", { method: way }); }
    } catch (err: any) {
      const code = err?.code || "";
      console.warn(`[auth] ${way} sign-in failed`, code);
      setError(code === "auth/unauthorized-domain" ? `${WAYS[way].label} sign-in isn't available on this address yet. Use your email and password, or contact support.`
        : code === "auth/account-exists-with-different-credential" ? "You already have an account with that email. Sign in the way you did before, then add this one in Settings."
        : authErrorMessage(err, `We couldn't complete ${WAYS[way].label} sign-in. Please try again.`));
    } finally {
      going.current = null; setLoading(false);
    }
  };

  const finish = async (address: string) => {
    setError(""); setLoading(true);
    try { going.current = "in"; await finishLink(address); enter(); logActivity("auth.login", { method: "link" }); }
    catch (err: any) {
      const code = err?.code || "", spent = code === "auth/invalid-action-code" || code === "auth/expired-action-code";
      setMode(spent ? "link" : "confirm"); setError(spent ? "That link was already used or is too old. Send yourself a new one." : code === "auth/invalid-email" ? "That isn't the email the link was sent to." : authErrorMessage(err, "The link didn't work. Check your connection and try again."));
    } finally { going.current = null; setLoading(false); }
  };
  // On the device that asked for the link there is nothing left to do.
  useEffect(() => { if (arrived.current || !openedFromLink(auth)) return; arrived.current = true; const address = linkEmail(); if (address) void finish(address); });
  const handleLink = async (e: React.FormEvent) => {
    e.preventDefault(); if (mode === "confirm") { void finish(email); return; }
    setError(""); setNotice(""); setLoading(true);
    try { await sendLink(email); setNotice(`We've sent a sign-in link to ${email.trim()}. Open it on this device. It can take a minute, and it may be in your spam folder.`); }
    catch (err: any) { setError(err?.code === "auth/quota-exceeded" ? "Too many links were sent today. Use another way to sign in." : authErrorMessage(err, "We couldn't send the link. Check your connection and try again.")); }
    finally { setLoading(false); }
  };

  const resetting = mode === "reset", linking = mode === "link" || mode === "confirm", asking = !resetting && !linking;
  const signupPaused = isSignUp && !settings.signupEnabled && asking;
  const longEnough = password.length >= MIN_PASSWORD;

  return (
    <div className="member-shell auth-page">
      <div className="auth-stage landing-dark">
        <Link to="/" className="auth-back"><ArrowLeft size={18} aria-hidden="true" /> {inApp() ? "Back" : "Back to Home"}</Link>
        <LiveBell ref={bell} mood={loading ? "busy" : typing ? "lean" : "idle"} />
        <p className="auth-name"><BrandName /></p>
      </div>
      <main className="flex flex-col px-5 pb-6 sm:px-10">
        <div className="auth-form mx-auto flex w-full max-w-sm flex-1 flex-col justify-center pb-8 pt-6 lg:py-10" onFocus={event => setTyping(event.target instanceof HTMLInputElement)} onBlur={() => setTyping(false)}>
          <div key={`${mode}-${isSignUp}`} className="auth-swap"><h1 className="text-3xl font-bold">
            {resetting ? "Reset Password" : mode === "confirm" ? "Almost in" : linking ? "Sign in by email" : isSignUp ? "Create Account" : settings.loginTitle}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {resetting
              ? "We'll email you a secure link to set a new password"
              : mode === "confirm" ? "Type the email address the link was sent to, so we know it's you."
              : linking ? "We'll email you a link that signs you in. No password needed."
              : (returning ?? waitingInvitation())?.startsWith("/join/") ? `${isSignUp ? "Create your account" : "Sign in"} and we'll take you straight back to your coach's invitation.`
              : returning ? "Sign in to continue. We'll take you straight to the page you opened."
              : isSignUp ? allAvailableFeaturesFree(config) ? brand.tagline : `Your first ${TRIAL_DAYS} days have everything in ${trialName(config)}, free. No card needed.` : settings.loginDescription}
          </p></div>

          <form onSubmit={resetting ? handleReset : linking ? handleLink : handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="auth-email" className="mb-2 block text-sm font-medium">Email</label>
              <input id="auth-email" type="email" autoComplete="email" placeholder="you@example.com" value={email}
                onChange={(e) => setEmail(e.target.value)} className={FIELD} required />
            </div>
            {asking && (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label htmlFor="auth-password" className="block text-sm font-medium">Password</label>
                  {!isSignUp && (
                    <button type="button" onClick={() => { setMode("reset"); setError(""); setNotice(""); }} className="-my-2 min-h-10 text-sm font-medium text-primary hover:underline">
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input id="auth-password" type={showPassword ? "text" : "password"} autoComplete={isSignUp ? "new-password" : "current-password"}
                    value={password} onChange={(e) => setPassword(e.target.value)} className={`${FIELD} pr-12`}
                    aria-describedby={isSignUp ? "password-rule" : undefined} required minLength={MIN_PASSWORD} />
                  <button type="button" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-1.5 top-1.5 grid h-9 w-9 place-items-center rounded-lg text-muted-foreground transition-colors hover:text-foreground">
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                {isSignUp && (
                  <p id="password-rule" className={`mt-2 flex items-center gap-1.5 text-xs ${longEnough ? "text-success" : "text-muted-foreground"}`}>
                    <Check size={14} className={longEnough ? "" : "opacity-40"} />
                    {longEnough ? "Long enough" : `Use at least ${MIN_PASSWORD} characters`}
                  </p>
                )}
              </div>
            )}

            {signupPaused && <p role="status" className="text-sm text-muted-foreground">Registration is currently paused. Existing members can sign in.</p>}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            {notice && <p role="status" className="text-sm text-primary">{notice}</p>}

            <button type="submit" disabled={loading || signupPaused} className="member-action large w-full disabled:opacity-50">
              {loading ? "Please wait…" : resetting ? "Send reset link" : mode === "confirm" ? "Sign In" : linking ? "Send me a link" : isSignUp ? "Sign Up" : "Sign In"}
            </button>

            {isSignUp && asking && <p className="text-xs leading-relaxed text-muted-foreground">By creating an account you agree to the <Link to="/terms" className="font-medium text-foreground underline">terms of use</Link>. The <Link to="/privacy" className="font-medium text-foreground underline">privacy policy</Link> explains what we keep and why.</p>}

            {!asking && (
              <button type="button" onClick={() => { setMode("credentials"); setError(""); setNotice(""); }} className="w-full py-1 text-sm text-muted-foreground transition-colors hover:text-foreground">
                Back to sign in
              </button>
            )}
          </form>

          {asking && (
            <>
              <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" /></div>
              <div className={`grid gap-2.5 ${ways.length > 2 ? "grid-cols-2" : "grid-cols-1"}`}>
                {ways.map((way, i) => <button key={way} type="button" onClick={() => void handleWay(way)} disabled={loading || signupPaused} className={`member-action secondary large w-full min-w-0 disabled:opacity-50 ${ways.length % 2 && !i ? "col-span-full" : ""}`}><WayIcon way={way} />{ways.length > 2 && !(ways.length % 2 && !i) ? WAYS[way].label : `Continue with ${WAYS[way].label}`}</button>)}
                {settings.signInLink && <button type="button" onClick={() => { setMode("link"); setError(""); setNotice(""); }} disabled={loading || signupPaused} className="member-action secondary large col-span-full w-full disabled:opacity-50"><Mail size={18} aria-hidden="true" />Email me a sign-in link</button>}
              </div>
              {!isSignUp && <p className="mt-3 text-sm text-muted-foreground">{last ? <>Last time on this device you used <strong className="font-semibold text-foreground">{last === "password" ? "your password" : last === "link" ? "an emailed link" : WAYS[last].label}</strong>.</> : "Use the same sign-in method you used to create your account."}</p>}
              <p className="mt-5 text-sm text-muted-foreground">
                {isSignUp ? "Already have an account?" : "Don't have an account?"}{" "}
                <button type="button" disabled={!isSignUp && !settings.signupEnabled} onClick={() => { setIsSignUp(!isSignUp); setError(""); setNotice(""); bell.current?.play("flip"); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="min-h-10 px-1 font-semibold text-primary hover:underline">
                  {isSignUp ? "Sign In" : "Sign Up"}
                </button>
              </p>
            </>
          )}
        </div>
        <BuiltBy className="text-center" />
      </main>
    </div>
  );
}
