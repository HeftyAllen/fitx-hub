import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import {
  User,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signInWithEmailLink,
  sendSignInLinkToEmail,
  linkWithPopup,
  unlink,
  getRedirectResult,
  signOut,
  sendPasswordResetEmail,
  sendEmailVerification,
  updatePassword,
  deleteUser,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  EmailAuthProvider,
} from "firebase/auth";
import { doc, getDoc, setDoc, serverTimestamp, onSnapshot, runTransaction } from "@/lib/data/firestore";
import { protectStorage } from "@/lib/session";
import { auth, db } from "@/lib/firebase";
import { dropLock } from "@/lib/app-lock";
import { finishedLink, linkAddress, rememberWay, waitForLink, WAYS, wayOf, type Way } from "@/lib/sign-in";
import { eraseMember } from "@/lib/erase-member";
import { unregisterPushBeforeSignOut } from "@/lib/pushNotifications";
import { appRouteUrl } from "@/lib/app-paths";

interface AuthContextType {
  user: User | null;
  loading: boolean;
  userProfile: any | null;
  needsOnboarding: boolean;
  profileError: string | null;
  retryProfile: () => void;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<User>;
  /** False when they closed the window or were sent to a full page instead. */
  signInWith: (way: Way) => Promise<boolean>;
  sendLink: (email: string) => Promise<void>;
  finishLink: (email: string) => Promise<void>;
  connect: (way: Way) => Promise<void>;
  disconnect: (way: Way) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  sendReset: (email: string) => Promise<void>;
  sendVerification: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  deleteAccount: (currentPassword?: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);


/** Short human-friendly member code, e.g. FX-7K2Q4M — searchable by admins. */
function makeMemberCode(uid: string) {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let hash = 0;
  for (let i = 0; i < uid.length; i++) hash = (hash * 31 + uid.charCodeAt(i)) >>> 0;
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += alphabet[hash % alphabet.length];
    hash = Math.floor(hash / alphabet.length) + (i + 1) * 7919;
  }
  return `FX-${out}`;
}

async function syncUserDoc(user: User) {
  try {
    const profRef = doc(db, "users", user.uid, "profile", "data");
    const indexRef = doc(db, "users", user.uid);
    await runTransaction(db, async transaction => {
      const [profSnap, indexSnap] = await Promise.all([transaction.get(profRef), transaction.get(indexRef)]);
      // Retry against the current profile if onboarding or Settings saved while
      // sign-in was syncing. An older directory name must not overwrite it.
      const existing = { ...(indexSnap.data() ?? {}), ...(profSnap.data() ?? {}) };
      const summary: Record<string, unknown> = {
        email: user.email ?? null,
        name: existing.name ?? user.displayName ?? null,
        photoURL: existing.photoURL ?? user.photoURL ?? null,
        providerId: user.providerData?.[0]?.providerId ?? "password",
        lastLoginAt: serverTimestamp(), uid: user.uid,
        memberCode: existing.memberCode ?? makeMemberCode(user.uid),
      };
      if (!profSnap.data()?.createdAt) summary.createdAt = existing.createdAt ?? serverTimestamp();
      transaction.set(profRef, summary, { merge: true });
      transaction.set(indexRef, { ...summary, onboardingCompleted: !!profSnap.data()?.goalType }, { merge: true });
    });
  } catch (e) {
    console.warn("[auth] syncUserDoc failed", e);
  }
}


export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileAttempt, setProfileAttempt] = useState(0);
  // Firebase changes the same user object in place, so adding a way to sign in needs a nudge to show.
  const [, setTick] = useState(0);

  const fetchProfile = async (uid: string) => {
    const snap = await getDoc(doc(db, "users", uid, "profile", "data"));
    if (auth.currentUser?.uid !== uid) return;
    setUserProfile(snap.exists() ? snap.data() : null);
    setProfileError(null);
  };

  useEffect(() => {
    // Completes a Google redirect sign-in (used when popups are blocked, e.g. in the preview iframe).
    getRedirectResult(auth).catch((e) => console.warn("[auth] redirect result", e));
  }, []);

  useEffect(() => {
    let stopProfile = () => {};
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      stopProfile();
      // Hold routing until this identity's profile is known. Otherwise the
      // previous anonymous state can send an existing member to onboarding.
      setLoading(!!user);
      setUser(user);
      setUserProfile(null);
      setProfileError(null);
      if (user) {
        // Do not wait for a server-acknowledged write during offline startup.
        if (navigator.onLine) void syncUserDoc(user);
        void protectStorage();
        stopProfile = onSnapshot(doc(db, "users", user.uid, "profile", "data"), { includeMetadataChanges: true }, snap => {
          if (auth.currentUser?.uid !== user.uid) return;
          if (snap.metadata.fromCache && !snap.exists() && navigator.onLine) return;
          setUserProfile(snap.exists() ? snap.data() : null);
          setProfileError(null);
          setLoading(false);
        }, error => {
          if (auth.currentUser?.uid !== user.uid) return;
          console.warn("[auth] profile read failed", error.code);
          setProfileError(error.code === "permission-denied"
            ? "You're signed in, but access to your profile was denied. Please contact support, then retry."
            : "You're signed in, but we couldn't load your profile. Check your connection and try again.");
          setLoading(false);
        });
      } else {
        setUserProfile(null);
        setLoading(false);
      }
    });
    return () => { unsubscribe(); stopProfile(); };
  }, [profileAttempt]);

  const signIn = async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password); rememberWay("password");
  };

  const signUp = async (email: string, password: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    // Kick off email verification so members can confirm their address.
    try {
      await sendEmailVerification(cred.user, { url: appRouteUrl("/dashboard") });
    } catch (e) {
      console.warn("[auth] verification email failed", e);
    }
    return cred.user;
  };


  const signInWith = async (way: Way) => {
    const provider = WAYS[way].make();
    try {
      await signInWithPopup(auth, provider);
    } catch (e: any) {
      const code = e?.code || "";
      // Closing the window means they changed their mind.
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request" || code === "auth/user-cancelled") return false;
      // Some browsers block the window. A full page works there.
      if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment" || code === "auth/web-storage-unsupported") { rememberWay(way); await signInWithRedirect(auth, provider); return false; }
      throw e;
    }
    rememberWay(way); return true;
  };

  /** Emails a link that signs them in, so there is no password to remember. */
  const sendLink = async (email: string) => {
    const back = new URL(import.meta.env.BASE_URL, window.location.origin); back.searchParams.set("signin", "link");
    await sendSignInLinkToEmail(auth, email.trim(), { url: back.href, handleCodeInApp: true });
    waitForLink(email.trim());
  };
  const finishLink = async (email: string) => {
    try { await signInWithEmailLink(auth, email.trim(), linkAddress()); }
    catch (e: any) { if (e?.code === "auth/invalid-action-code" || e?.code === "auth/expired-action-code") finishedLink(); throw e; }
    finishedLink(); rememberWay("link");
  };
  const connect = async (way: Way) => { if (!auth.currentUser) throw new Error("You need to be signed in."); await linkWithPopup(auth.currentUser, WAYS[way].make()); await auth.currentUser.reload(); setTick(value => value + 1); };
  const disconnect = async (way: Way) => { const current = auth.currentUser; if (!current) throw new Error("You need to be signed in."); if (current.providerData.length < 2) throw new Error("That's the only way into your account. Add another one first."); await unlink(current, WAYS[way].providerId); setTick(value => value + 1); };

  const logout = async () => {
    const leaving = auth.currentUser?.uid;
    await unregisterPushBeforeSignOut();
    await signOut(auth);
    if (leaving) dropLock(leaving);
    setUserProfile(null);
  };

  const refreshProfile = async () => {
    if (user) await fetchProfile(user.uid);
  };

  /** Sends the Firebase password-reset email; the link opens Firebase's hosted reset page. */
  const sendReset = async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim(), {
      url: appRouteUrl("/auth"),
      handleCodeInApp: false,
    });
  };

  const sendVerification = async () => {
    const current = auth.currentUser;
    if (!current) throw new Error("You need to be signed in.");
    await sendEmailVerification(current, { url: appRouteUrl("/dashboard") });
  };

  /** Re-authenticates the member — required by Firebase before password change or deletion. */
  const reauth = async (currentPassword?: string) => {
    const current = auth.currentUser;
    if (!current) throw new Error("You need to be signed in.");
    const isPassword = current.providerData.some((p) => p.providerId === "password");
    if (isPassword) {
      if (!currentPassword) throw new Error("Enter your current password to continue.");
      const cred = EmailAuthProvider.credential(current.email ?? "", currentPassword);
      await reauthenticateWithCredential(current, cred);
    } else {
      const way = current.providerData.map(p => wayOf(p.providerId)).find(Boolean) ?? "google";
      await reauthenticateWithPopup(current, WAYS[way].make());
    }
    return current;
  };

  const changePassword = async (currentPassword: string, newPassword: string) => {
    const current = await reauth(currentPassword);
    await updatePassword(current, newPassword);
  };

  const deleteAccount = async (currentPassword?: string) => {
    const current = await reauth(currentPassword);
    // Turning notifications off first forgets this device. Their records go before the sign-in, which is what allows deleting them.
    await unregisterPushBeforeSignOut();
    await eraseMember(current.uid);
    await deleteUser(current); dropLock(current.uid);
    setUserProfile(null);
  };

  // Onboarding considered complete when profile has a goalType.
  const needsOnboarding = !!user && !profileError && (!userProfile || !userProfile.goalType);

  return (
    <AuthContext.Provider value={{
      user, loading, userProfile, needsOnboarding, profileError, retryProfile: () => setProfileAttempt(value => value + 1),
      signIn, signUp, signInWith, sendLink, finishLink, connect, disconnect, logout, refreshProfile,
      sendReset, sendVerification, changePassword, deleteAccount,
    }}>

      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
};
