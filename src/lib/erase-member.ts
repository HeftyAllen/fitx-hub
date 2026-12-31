import { deleteObject, listAll, ref, type StorageReference } from "firebase/storage";
import type { Firestore } from "firebase/firestore";
import { auth, db, storage } from "@/lib/firebase";
import { usingPostgres } from "@/lib/data/firestore";
import { databaseCall } from "@/lib/data/live";

/** Everything Kilojoy keeps under a member. The profile goes last, because it is what lets them delete the rest. */
const COLLECTIONS = ["adminInvites", "calendarEntries", "foodLogs", "nutritionLogs", "groceryList", "joinedChallenges", "libraryOptIns", "mealPlan", "mealPlanEntries", "mealPlans", "groceryUsual", "myProducts", "savedRecipes", "runs", "runTracks", "runSettings",
  "measurements", "personalRecords", "progressPhotos", "streaks", "weightLogs", "workoutLogs", "workoutPlans", "xp", "profile"];

export async function eraseFiles(folder: StorageReference): Promise<void> {
  const { items, prefixes } = await listAll(folder);
  await Promise.all([...items.map(item => deleteObject(item).catch(error => { if (error?.code !== "storage/object-not-found") throw error; })), ...prefixes.map(eraseFiles)]);
}

async function eraseFirestore(firestore: Firestore, uid: string) {
  const { collection, deleteDoc, doc, getDocs, serverTimestamp, setDoc } = await import("firebase/firestore");
  for (const name of COLLECTIONS) await Promise.all((await getDocs(collection(firestore, "users", uid, name))).docs.map(item => deleteDoc(item.ref)));
  // Firestore does not let members remove this last record themselves, so nothing personal stays in it.
  await setDoc(doc(firestore, "users", uid), { uid, deleted: true, deletedAt: serverTimestamp() });
}

/** Deletes a member's photos and records. Throws, with everything else left in place, if the photos can't be removed. */
export async function eraseMember(uid: string) {
  const photos = () => eraseFiles(ref(storage, `users/${uid}`));
  if (!usingPostgres) { await photos(); await eraseFirestore(db, uid); return; }
  const erase = databaseCall(auth);
  // A subscription must stop before the account goes, or the card would keep being charged.
  const { payments } = await import("@/lib/payments");
  const paying = uid === auth.currentUser?.uid ? !!(await payments.mine())?.sub : (await payments.admin()).subs.some(item => item.uid === uid);
  // Refusals, such as the only administrator leaving, must come before anything is deleted.
  await erase("fitx_erase_member", { p_uid: uid, p_check: true });
  if (paying) await payments.cancel(uid);
  await photos();
  // The copy left behind in Firestore by the move. The app no longer reads it, so a refusal must not stop the deletion.
  try { await eraseFirestore((await import("firebase/firestore")).getFirestore(auth.app), uid); } catch (error) { console.warn("[erase] old Firestore copy", error); }
  await erase("fitx_erase_member", { p_uid: uid });
}
