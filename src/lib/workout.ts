import { helped } from "./equipment";
import { SWITCH, withTiming } from "./holds";
import { workoutDate } from "./member-metrics";

/** The sums behind a live workout. No screens here, so each one can be tested on its own. */
export interface WorkoutSet { weight: number; reps: number; completed: boolean; note?: string }
export interface SessionExercise {
  name: string; bodyPart: string; target: string; equipment: string; gifUrl?: string; instructions?: string[]; secondaryMuscles?: string[];
  plannedSets: number; plannedReps: number; restSeconds: number; sets: WorkoutSet[];
  /** Set when the member turned the weight field on or off for this exercise. */
  trackWeight?: boolean;
  /** The number is seconds to keep going, not how many to do. */
  timed?: boolean;
  /** A timed one that is done once on the left and once on the right. The seconds are for each side. */
  sides?: boolean;
  /** The exercise service's name for it, when ours is different. Only used to find the picture. */
  photo?: string;
}
export type PlannedExercise = Partial<Omit<SessionExercise, "sets" | "plannedSets" | "plannedReps">> & { name: string; sets?: number; reps?: number };
export interface PastWorkout { date?: unknown; exercises?: { name?: string; timed?: boolean; sets?: Partial<WorkoutSet>[] }[] }
export interface LastTime { dateMs: number; timed?: boolean; sets: { weight: number; reps: number }[] }

const plain = (name?: string) => (name ?? "").trim().toLowerCase().replace(/\s+/g, " ");
/** Barbells, dumbbells, cables and machines need a weight; bodyweight work does not. */
export const usesWeight = (exercise: { equipment?: string; trackWeight?: boolean }) =>
  exercise.trackWeight ?? !!(exercise.equipment && !/body ?weight|none|band|rope|treadmill|hammer|roller|(stability|bosu) ball|bike|elliptical|stepmill|skierg|ergometer|tire/i.test(exercise.equipment));

export const planToSession = (exercises: PlannedExercise[]): SessionExercise[] => exercises.map(withTiming).map(ex => {
  const count = Math.min(20, Math.max(1, Math.round(ex.sets || 3))), reps = Math.max(1, ex.reps || 10);
  return { name: ex.name, bodyPart: ex.bodyPart || "", target: ex.target || "", equipment: ex.equipment || "body weight", ...(ex.gifUrl ? { gifUrl: ex.gifUrl } : {}), ...(ex.timed ? { timed: true, ...(ex.sides ? { sides: true } : {}) } : {}), ...(ex.photo ? { photo: ex.photo } : {}), instructions: ex.instructions || [], secondaryMuscles: ex.secondaryMuscles || [],
    plannedSets: count, plannedReps: reps, restSeconds: Math.max(0, ex.restSeconds ?? 60), sets: Array.from({ length: count }, () => ({ weight: 0, reps, completed: false })) };
});

const when = (date: unknown) => workoutDate(date)?.getTime() ?? 0;
/** What was lifted the last time each exercise was done. */
export function lastTimes(logs: PastWorkout[]): Map<string, LastTime> {
  const found = new Map<string, LastTime>();
  for (const log of logs) for (const exercise of log.exercises ?? []) {
    const key = plain(exercise.name), dateMs = when(log.date), known = found.get(key);
    const sets = (exercise.sets ?? []).filter(set => set.completed !== false && Number(set.reps) > 0).map(set => ({ weight: Number(set.weight) || 0, reps: Number(set.reps) }));
    if (key && sets.length && (!known || dateMs > known.dateMs)) found.set(key, { dateMs, sets, ...(exercise.timed ? { timed: true } : {}) });
  }
  return found;
}
export const lastTimeFor = (found: Map<string, LastTime>, name: string) => found.get(plain(name));
/** Starts each untouched exercise from the weights used last time, so nobody has to remember them. */
export const startFromLast = (exercises: SessionExercise[], found: Map<string, LastTime>) => exercises.map(exercise => {
  const last = lastTimeFor(found, exercise.name);
  if (!last || !usesWeight(exercise) || exercise.sets.some(set => set.completed || set.weight)) return exercise;
  return { ...exercise, sets: exercise.sets.map((set, index) => ({ ...set, weight: (last.sets[index] ?? last.sets.at(-1)!).weight })) };
});

export const doneSets = (exercise: SessionExercise) => exercise.sets.filter(set => set.completed);
export const volumeOf = (exercises: SessionExercise[]) => exercises.reduce((sum, ex) => sum + (ex.timed || helped(ex) ? 0 : doneSets(ex).reduce((total, set) => total + set.weight * set.reps, 0)), 0);
export const bestSet = (sets: { weight: number; reps: number }[]) => sets.reduce<{ weight: number; reps: number } | null>((best, set) => !best || set.weight > best.weight || (set.weight === best.weight && set.reps > best.reps) ? { weight: set.weight, reps: set.reps } : best, null);

/** "12 reps", "45 sec", "5 min" or "30 sec each side". */
export const amount = (count: number, timed?: boolean, sides?: boolean) => timed ? `${count >= 120 && count % 60 === 0 ? `${count / 60} min` : `${count} sec`}${sides ? " each side" : ""}` : `${count} ${count === 1 ? "rep" : "reps"}`;
/** 4:05, and 1:04:05 once it passes the hour. */
export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds)), two = (n: number) => String(n).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}
export function daysAgo(ms: number, now = Date.now()) {
  const day = (value: number) => { const date = new Date(value); return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 864e5; };
  const days = day(now) - day(ms);
  return days <= 0 ? "earlier today" : days === 1 ? "yesterday" : days < 14 ? `${days} days ago` : new Date(ms).toLocaleDateString("en-ZA", { day: "numeric", month: "short" });
}
/** Lifting time, the rests between sets, and a moment to change over. There is nothing to load or set up before a hold. */
export const planMinutes = (exercises: { sets?: number; reps?: number; restSeconds?: number; timed?: boolean; sides?: boolean }[] = []) => Math.round(exercises.map(withTiming).reduce((sum, ex) => sum + (ex.sets || 3) * (ex.timed ? ((ex.reps ?? 45) * (ex.sides ? 2 : 1) + (ex.sides ? SWITCH : 0)) / 60 : .75) + Math.max(0, (ex.sets || 3) - 1) * (ex.restSeconds ?? 60) / 60 + (ex.timed ? .5 : 1.5), 0));
