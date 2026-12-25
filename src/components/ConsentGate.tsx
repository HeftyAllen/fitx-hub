import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { doc, serverTimestamp, setDoc } from "@/lib/data/firestore";
import { db } from "@/lib/firebase";
import { previewing } from "@/lib/preview";
import { useAuth } from "@/contexts/AuthContext";
import { logActivity } from "@/lib/activity";
import { hasConsented, LEGAL_VERSION } from "@/lib/legal";

/** Asks members who joined before the policy existed, or before it last changed. New members agree during setup. */
export default function ConsentGate() {
  const { user, userProfile, logout } = useAuth();
  const [saving, setSaving] = useState(false), [error, setError] = useState("");
  const { pathname } = useLocation();
  // Settings stays open, so someone who disagrees can still delete their account.
  if (previewing || pathname === "/settings" || !user || !userProfile?.goalType || hasConsented(userProfile)) return null;
  const agree = async () => {
    setSaving(true); setError("");
    try {
      const save = setDoc(doc(db, "users", user.uid, "profile", "data"), { consent: { version: LEGAL_VERSION, at: serverTimestamp() } }, { merge: true });
      // Offline, the answer is kept on this device and sent later.
      if (navigator.onLine) await save; else save.catch(() => {});
      void logActivity("account.consent", { version: LEGAL_VERSION });
    } catch { setError("Your answer could not be saved. Check your connection and try again."); }
    finally { setSaving(false); }
  };
  return <AlertDialog open>
    <AlertDialogContent className="member-shell max-w-md !min-h-0 rounded-2xl" onEscapeKeyDown={event => event.preventDefault()}>
      <AlertDialogHeader><AlertDialogTitle>Your information, your choice</AlertDialogTitle>
        <AlertDialogDescription className="leading-relaxed">We store your weight, food, workouts, photos and the routes you record so the app can track your progress. Please read the <Link className="font-semibold text-primary underline" to="/privacy" target="_blank">privacy policy</Link> and <Link className="font-semibold text-primary underline" to="/terms" target="_blank">terms of use</Link>, then agree to carry on.</AlertDialogDescription></AlertDialogHeader>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <AlertDialogFooter><button className="member-action secondary" disabled={saving} onClick={() => void logout()}>Sign out</button><button className="member-action" disabled={saving} onClick={agree}>{saving ? "Saving…" : "I agree"}</button></AlertDialogFooter>
      <p className="text-xs text-muted-foreground">Don't agree? You can delete your account and everything in it <Link className="underline" to="/settings">in Settings</Link>.</p>
    </AlertDialogContent>
  </AlertDialog>;
}
