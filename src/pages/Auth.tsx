import { useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useBrand, useSiteSettings } from "@/contexts/SiteSettingsContext";
import logoMark from "@/assets/logo-mark.png";
import trackImg from "@/assets/landing-track.jpg";
import { ArrowLeft, Check, Eye, EyeOff } from "lucide-react";
import { logActivity } from "@/lib/activity";
import { authErrorMessage } from "@/lib/auth-errors";
import { safeReturnPath } from "@/lib/return-path";

const MIN_PASSWORD = 6; // Firebase Auth's minimum
const FIELD = "h-12 w-full rounded-xl border border-input bg-secondary px-4 text-base text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-primary";

export default function Auth() {
  const brand = useBrand(logoMark);
  const settings = useSiteSettings();
  const [searchParams] = useSearchParams();
  const [isSignUp, setIsSignUp] = useState(searchParams.get("signup") === "true");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [mode, setMode] = useState<"credentials" | "reset">("credentials");
  const returning = safeReturnPath(searchParams.get("next"));
  const { signIn, signUp, signInWithGoogle, sendReset } = useAuth();
  // AuthRedirect and DashboardGate route once the profile and role are ready.
  // A late submit callback must not navigate away from the user's next screen.

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (isSignUp) {
        if (!settings.signupEnabled) throw new Error("Registration is currently paused. Existing members can sign in.");
        await signUp(email.trim(), password);
        logActivity("auth.signup", { email });
      } else {
        await signIn(email.trim(), password);
        logActivity("auth.login", { email });
      }
    } catch (err: any) {
      setError(authErrorMessage(err));
    } finally {
      setLoading(false);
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


  const handleGoogle = async () => {
    setError("");
    setLoading(true);
    try {
      await signInWithGoogle();
      logActivity("auth.login", { method: "google" });
    } catch (err: any) {
      const code = err?.code || "";
      console.warn("[auth] Google sign-in failed", code);
      if (code === "auth/unauthorized-domain") {
        setError("Google sign-in isn't available on this address yet. Use your email and password, or contact support.");
      } else if (code === "auth/account-exists-with-different-credential") {
        setError(authErrorMessage(err));
      } else {
        setError(authErrorMessage(err, "We couldn't complete Google sign-in. Please try again."));
      }
    } finally {
      setLoading(false);
    }
  };

  const resetting = mode === "reset";
  const signupPaused = isSignUp && !settings.signupEnabled && !resetting;
  const longEnough = password.length >= MIN_PASSWORD;

  return (
    <div className="member-shell grid grid-cols-1 min-h-screen lg:grid-cols-[1fr_minmax(0,46%)]">
      <main className="flex flex-col px-5 py-6 sm:px-10">
        <Link to="/" className="inline-flex items-center gap-2 self-start py-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
          <ArrowLeft size={16} /> Back to Home
        </Link>

        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
          <p className="flex min-w-0 items-center gap-3 self-start"><img src={brand.logo} alt="" className="h-12 w-auto max-w-[60%] object-contain" /><span className="truncate text-lg font-extrabold tracking-[-.04em]">{brand.name}</span></p>
          <h1 className="mt-7 text-3xl font-bold">
            {resetting ? "Reset Password" : isSignUp ? "Create Account" : settings.loginTitle}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {resetting
              ? "We'll email you a secure link to set a new password"
              : returning ? "Sign in to continue. We'll take you straight to the page you opened."
              : isSignUp ? brand.tagline : settings.loginDescription}
          </p>

          <form onSubmit={resetting ? handleReset : handleSubmit} className="mt-8 space-y-5">
            <div>
              <label htmlFor="auth-email" className="mb-2 block text-sm font-medium">Email</label>
              <input id="auth-email" type="email" autoComplete="email" placeholder="you@example.com" value={email}
                onChange={(e) => setEmail(e.target.value)} className={FIELD} required />
            </div>
            {!resetting && (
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
              {loading ? "Please wait…" : resetting ? "Send reset link" : isSignUp ? "Sign Up" : "Sign In"}
            </button>

            {isSignUp && !resetting && <p className="text-xs leading-relaxed text-muted-foreground">By creating an account you agree to the <Link to="/terms" className="font-medium text-foreground underline">terms of use</Link>. The <Link to="/privacy" className="font-medium text-foreground underline">privacy policy</Link> explains what we keep and why.</p>}

            {resetting && (
              <button type="button" onClick={() => { setMode("credentials"); setError(""); setNotice(""); }} className="w-full py-1 text-sm text-muted-foreground transition-colors hover:text-foreground">
                Back to sign in
              </button>
            )}
          </form>

          {!resetting && (
            <>
              <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" /></div>
              <button type="button" onClick={handleGoogle} disabled={loading || signupPaused} className="member-action secondary large w-full disabled:opacity-50">
                <svg width="18" height="18" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                </svg>
                Continue with Google
              </button>
              {!isSignUp && <p className="mt-3 text-xs text-muted-foreground">Use the same sign-in method you used to create your account.</p>}
              <p className="mt-7 text-sm text-muted-foreground">
                {isSignUp ? "Already have an account?" : "Don't have an account?"}{" "}
                <button type="button" disabled={!isSignUp && !settings.signupEnabled} onClick={() => { setIsSignUp(!isSignUp); setError(""); setNotice(""); }} className="min-h-10 px-1 font-semibold text-primary hover:underline">
                  {isSignUp ? "Sign In" : "Sign Up"}
                </button>
              </p>
            </>
          )}
        </div>
      </main>
      <div className="hidden p-4 pl-0 lg:block">
        <img src={trackImg} alt="" className="sticky top-4 h-[calc(100vh-2rem)] w-full rounded-[1.75rem] object-cover object-[55%_50%]" />
      </div>
    </div>
  );
}
