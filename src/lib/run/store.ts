import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, Timestamp, updateDoc, writeBatch } from "@/lib/data/firestore";
import { logActivity } from "@/lib/activity";
import { db } from "@/lib/firebase";
import { dropQueued, queueWorkout, type QueuedWorkout } from "@/lib/offline/queue";
import { decodeTrack, encodeLine, encodeTrack, sketch, type Point } from "./geo";
import { allBests, isSport, type RunSummary } from "./stats";

/* A run is three records under its owner: `runs` is light and listed, `runTracks` holds the full line and is only read when
   someone opens it, and `workoutLogs` makes it count everywhere a workout does (streaks, calendar, the weekly goal). */
export type NewRun = Omit<RunSummary, "line">;
const number = (value: unknown, fallback = 0) => typeof value === "number" && Number.isFinite(value) ? value : fallback, text = (value: unknown) => typeof value === "string" ? value : "";

export function readRun(id: string, raw: Record<string, unknown>): RunSummary | null {
  const date = raw.date as { toMillis?: () => number } | number | undefined, at = typeof date === "number" ? date : date?.toMillis?.(); if (!isSport(raw.sport) || !at) return null;
  const bests = raw.bests && typeof raw.bests === "object" ? Object.fromEntries(Object.entries(raw.bests).filter((pair): pair is [string, number] => number(pair[1]) > 0)) : {};
  return { id, at, sport: raw.sport, name: text(raw.name) || "Run", distance: number(raw.distance), seconds: number(raw.seconds), climb: number(raw.climb), kcal: number(raw.kcal) || null, source: raw.source === "typed" || raw.source === "file" ? raw.source : "gps", line: text(raw.line), bests, note: text(raw.note), feel: number(raw.feel) || null, shoe: text(raw.shoe) || null, guide: text(raw.guide) || null, bridged: number(raw.bridged) };
}
/** Put on this device first, so a dead spot at the end of a trail never costs anyone their run. Safe to call again with changes. */
export async function saveRun(uid: string, run: NewRun, points: Point[], breaks: number[]) {
  const { id, at, ...rest } = run;
  await queueWorkout(uid, id, { dateMs: at, planId: "run", planName: run.name, exercises: [], duration: Math.round(run.seconds), totalVolume: 0, notes: {}, run: { summary: { ...rest, distance: Math.round(run.distance), seconds: Math.round(run.seconds), breaks, line: points.length > 1 ? encodeLine(sketch(points)) : "" }, track: points.length > 1 ? encodeTrack(points) : "" } });
}
/** A run that hasn't reached the server yet, as it will look once it has. */
export const queuedRun = (entry: QueuedWorkout) => entry.payload.run ? readRun(entry.id, { ...entry.payload.run.summary, date: entry.payload.dateMs }) : null;

export async function writeRun(uid: string, id: string, log: Record<string, unknown>, run: { summary: Record<string, unknown>; track: string }, date: Timestamp) {
  const batch = writeBatch(db), under = (name: string) => doc(db, "users", uid, name, id);
  batch.set(under("runs"), { ...run.summary, date }); if (run.track) batch.set(under("runTracks"), { track: run.track });
  batch.set(under("workoutLogs"), { ...log, run: { sport: run.summary.sport, distance: run.summary.distance } }); await batch.commit();
  await syncBests(uid);
}
/** Keeps one personal record for each distance, holding whatever is the best right now. Plans without Personal records simply refuse it. */
export async function syncBests(uid: string) {
  try {
    const runs = (await getDocs(collection(db, "users", uid, "runs"))).docs.flatMap(item => readRun(item.id, item.data()) ?? []), records = collection(db, "users", uid, "personalRecords"), bests = allBests(runs);
    const saved = new Map((await getDocs(records)).docs.filter(item => item.id.startsWith("run-")).map(item => [item.id, item.data()]));
    await Promise.all(bests.map(best => { const id = `run-${best.id}`, value = Math.round(best.seconds / 60 * 100) / 100, was = saved.get(id); saved.delete(id); return was?.value === value ? undefined : setDoc(doc(records, id), { exerciseName: `${best.label} run`, category: "cardio", value, unit: "min", notes: best.run.name, date: Timestamp.fromMillis(best.run.at) }); }));
    await Promise.all([...saved.keys()].map(id => deleteDoc(doc(records, id))));
  } catch { /* Not on this plan, or offline again. The best times on the Run page don't need it. */ }
}
export async function editRun(uid: string, id: string, change: Partial<Pick<RunSummary, "name" | "note" | "feel" | "shoe">>) {
  await updateDoc(doc(db, "users", uid, "runs", id), change); if (change.name) await updateDoc(doc(db, "users", uid, "workoutLogs", id), { planName: change.name });
}
export async function deleteRun(uid: string, id: string) {
  await dropQueued(id); const batch = writeBatch(db); for (const name of ["runs", "runTracks", "workoutLogs"]) batch.delete(doc(db, "users", uid, name, id));
  await batch.commit(); void logActivity("run.delete"); await syncBests(uid);
}
export async function loadTrack(uid: string, id: string): Promise<{ points: Point[]; breaks: number[] }> {
  const [track, run] = await Promise.all([getDoc(doc(db, "users", uid, "runTracks", id)), getDoc(doc(db, "users", uid, "runs", id))]);
  return { points: decodeTrack(text(track.data()?.track)), breaks: Array.isArray(run.data()?.breaks) ? run.data()!.breaks : [] };
}

export interface Shoe { id: string; name: string; /** Metres already on them when they were added. */ worn: number; retired?: boolean }
export interface RunSettings { weekGoal: number; shoes: Shoe[]; hide: number }
export const RUN_DEFAULTS: RunSettings = { weekGoal: 15_000, shoes: [], hide: 200 };
export const readRunSettings = (raw?: Record<string, unknown>): RunSettings => ({ weekGoal: Math.min(300_000, Math.max(1000, number(raw?.weekGoal, RUN_DEFAULTS.weekGoal))), hide: [0, 200, 500, 1000].includes(number(raw?.hide, 200)) ? number(raw?.hide, 200) : 200,
  shoes: Array.isArray(raw?.shoes) ? raw.shoes.flatMap((shoe: Partial<Shoe>) => shoe && typeof shoe.id === "string" && typeof shoe.name === "string" ? [{ id: shoe.id, name: shoe.name, worn: number(shoe.worn), ...(shoe.retired ? { retired: true } : {}) }] : []) : [] });
export const saveRunSettings = (uid: string, change: Partial<RunSettings>) => setDoc(doc(db, "users", uid, "runSettings", "main"), change, { merge: true });
