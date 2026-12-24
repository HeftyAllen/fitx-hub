import { deleteObject, getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { auth, storage } from "@/lib/firebase";
import { databaseCall } from "@/lib/data/live";
import { eraseFiles } from "@/lib/erase-member";
import { shrinkPhoto } from "@/lib/shrink-photo";

export interface Person { uid: string; name: string; photo: string }
export interface Me extends Partial<Person> { open: boolean; joined?: boolean; bio?: string; weekly?: boolean; unseen?: number }
export type PostKind = "post" | "workout" | "record" | "meal";
export interface PostDetails { title?: string; minutes?: number; sets?: number; exercises?: number; volumeKg?: number; weightKg?: number; reps?: number; calories?: number; protein?: number }
export interface Post { id: string; by: Person; kind: PostKind; body: string; photos: string[]; details: PostDetails; at: string; mine: boolean; cheers: number; cheered: boolean; comments: number; following: boolean }
export interface Comment { id: string; by: Person; body: string; at: string; mine: boolean }
export interface Profile extends Person { bio: string; me: boolean; posts: number; followers: number; follows: number; following: boolean }
export interface News { by: Person; what: "cheer" | "comment" | "follow"; post: string | null; text: string | null; at: string }
export interface Report { id: string; reason: string; at: string; by: Person; body: string; photos: string[]; comment: boolean }

const ask = <T,>(name: string, args: Record<string, unknown> = {}) => databaseCall(auth)(`fitx_social_${name}`, args) as Promise<T>;
export const social = {
  me: () => ask<Me>("me"),
  join: (name: string, bio: string, photo: string, weekly: boolean) => ask<null>("join", { p_name: name, p_bio: bio, p_photo: photo, p_weekly: weekly }),
  leave: () => ask<null>("leave"),
  feed: (tab: "following" | "everyone", before?: string) => ask<Post[]>("feed", { p_tab: tab, p_before: before ?? null }),
  posts: (person: string, before?: string) => ask<Post[]>("feed", { p_person: person, p_before: before ?? null }),
  one: async (id: string) => (await ask<Post[]>("feed", { p_post: id }))[0] ?? null,
  post: (id: string, kind: PostKind, body: string, photos: string[], details: PostDetails) => ask<null>("post", { p_id: id, p_kind: kind, p_body: body, p_photos: photos, p_details: details }),
  remove: (post: string, comment?: string) => ask<null>("remove", { p_post: post, p_comment: comment ?? null }),
  cheer: (post: string, on: boolean) => ask<null>("cheer", { p_post: post, p_on: on }),
  comments: (post: string) => ask<Comment[]>("comments", { p_post: post }),
  comment: (id: string, post: string, body: string) => ask<null>("comment", { p_id: id, p_post: post, p_body: body }),
  follow: (person: string, on: boolean) => ask<null>("follow", { p_person: person, p_on: on }),
  block: (person: string, on: boolean) => ask<null>("block", { p_person: person, p_on: on }),
  blocked: () => ask<Person[]>("blocked"),
  person: (person: string) => ask<Profile>("person", { p_person: person }),
  people: (query = "") => ask<(Person & { bio: string; following: boolean })[]>("people", { p_query: query }),
  week: () => ask<(Person & { workouts: number; me: boolean })[]>("week"),
  news: () => ask<News[]>("news"),
  report: (post: string, reason: string, comment?: string) => ask<null>("report", { p_post: post, p_reason: reason, p_comment: comment ?? null }),
  reports: () => ask<Report[]>("reports"),
  resolve: (report: string, hide: boolean) => ask<null>("resolve", { p_report: report, p_hide: hide }),
};
/** Server messages are written for people; anything else means the connection. */
export const socialError = (error: unknown) => (error as { code?: string })?.code === "invalid-argument" || (error as { code?: string })?.code === "not-found" ? (error as Error).message : "That did not work. Check your connection and try again.";

export async function uploadPostPhotos(uid: string, post: string, files: File[]) {
  return Promise.all(files.map(async (file, index) => {
    const small = await shrinkPhoto(file), place = ref(storage, `users/${uid}/community/${post}_${index}`);
    await uploadBytes(place, small, { contentType: small.type || "image/jpeg" });
    return getDownloadURL(place);
  }));
}
/** The post is already gone by now, so a photo that can't be removed must not look like a failure. */
export const deletePostPhotos = (photos: string[]) => Promise.allSettled(photos.map(url => deleteObject(ref(storage, url))));

/** Photos first: if they can't be removed the profile stays, so "leave and delete" never leaves pictures behind unseen. */
export async function leaveCommunity(uid: string) { await eraseFiles(ref(storage, `users/${uid}/community`)); await social.leave(); }

export function ago(at: string, now = Date.now()) {
  const minutes = Math.floor((now - new Date(at).getTime()) / 60000);
  if (minutes < 1) return "just now"; if (minutes < 60) return `${minutes} min`; if (minutes < 1440) return `${Math.floor(minutes / 60)} h`; if (minutes < 10080) return `${Math.floor(minutes / 1440)} d`;
  return new Date(at).toLocaleDateString("en-ZA", { day: "numeric", month: "short", ...(now - new Date(at).getTime() > 300 * 864e5 ? { year: "numeric" } : {}) });
}
const n = (value: number) => Math.round(value).toLocaleString("en-ZA").replace(/[\u00a0\u202f,]/g, " ");
/** The few numbers worth showing for each kind of post. */
export function postStats(kind: PostKind, d: PostDetails): [string, string][] {
  const rows: [string, string | undefined][] = kind === "workout" ? [["Time", d.minutes !== undefined ? d.minutes >= 60 ? `${Math.floor(d.minutes / 60)} h ${Math.round(d.minutes % 60)} min` : `${Math.round(d.minutes)} min` : undefined], ["Sets", d.sets !== undefined ? n(d.sets) : undefined], ["Exercises", d.exercises !== undefined ? n(d.exercises) : undefined], ["Lifted", d.volumeKg ? `${n(d.volumeKg)} kg` : undefined]]
    : kind === "record" ? [["Weight", d.weightKg !== undefined ? `${+d.weightKg.toFixed(1)} kg` : undefined], ["Reps", d.reps ? n(d.reps) : undefined]]
    : kind === "meal" ? [["Calories", d.calories !== undefined ? n(d.calories) : undefined], ["Protein", d.protein !== undefined ? `${n(d.protein)} g` : undefined]] : [];
  return rows.filter((row): row is [string, string] => row[1] !== undefined);
}
