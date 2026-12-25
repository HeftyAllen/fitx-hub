import { initializeApp } from "firebase/app";
import { GoogleAuthProvider, connectAuthEmulator } from "firebase/auth";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  connectFirestoreEmulator,
  type Firestore,
} from "firebase/firestore";
import { usingPostgres } from "@/lib/data/firestore";
import { createLiveClient } from "@/lib/data/live";
import { openAuth } from "@/lib/session";
import { getStorage } from "firebase/storage";

// Firebase web config — public identifier (security enforced via Firestore/Storage rules).
// Safe to commit. Do NOT put server secrets (Spoonacular, RapidAPI, etc.) here.
const emulators = import.meta.env.MODE === "e2e" && ["localhost", "127.0.0.1"].includes(window.location.hostname);
const firebaseConfig = {
  apiKey: "AIzaSyAHEvRJuOyZ8SagrmioDFmrWH8rAqCu5Vk",
  authDomain: "fit-x-journey.firebaseapp.com",
  projectId: emulators ? "demo-fitx-workspaces" : "fit-x-journey",
  // New Firebase projects use *.firebasestorage.app — legacy projects use *.appspot.com.
  // Override via VITE_FIREBASE_STORAGE_BUCKET if your console shows the legacy host.
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ||
    "fit-x-journey.firebasestorage.app",
  messagingSenderId: "583991205621",
  appId: "1:583991205621:web:6db1600a16b23590c3efbc",
  measurementId: "G-XT12JJNNC3",
};

const app = initializeApp(firebaseConfig);
export const auth = openAuth(app);
if (emulators) connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });

// The app's data: PostgreSQL when VITE_DATA_BACKEND is "postgres", otherwise Firestore with offline storage (multi-tab safe).
function openFirestore() {
  const firestore = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  if (emulators) connectFirestoreEmulator(firestore, "127.0.0.1", 8085);
  return firestore;
}
export const db = usingPostgres ? createLiveClient(app, auth) as unknown as Firestore : openFirestore();

export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();
