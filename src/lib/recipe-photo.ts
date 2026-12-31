import { deleteObject, getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { storage } from "@/lib/firebase";
import { shrinkPhoto } from "./shrink-photo";

export async function uploadRecipePhoto(uid: string, recipe: string, file: File) {
  const small = await shrinkPhoto(file), place = ref(storage, `users/${uid}/recipes/${recipe}_${Date.now()}`);
  await uploadBytes(place, small, { contentType: small.type || "image/jpeg" }); return getDownloadURL(place);
}
/** The recipe no longer shows it, so one that can't be removed must not look like a failure. */
export const deleteRecipePhoto = (url: string) => { if (url) void deleteObject(ref(storage, url)).catch(() => {}); };
