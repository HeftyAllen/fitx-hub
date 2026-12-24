import { workoutDate } from "./member-metrics";

/** The sums behind a live workout. No screens here, so each one can be tested on its own. */
export interface WorkoutSet { weight: number; reps: number; completed: boolean; note?: string }
export interface SessionExercise {
  name: string; bodyPart: string; target: string; equipment: string; gifUrl?: string; instructions?: string[]; secondaryMuscles?: string[];
  plannedSets: number; plannedReps: number; restSeconds: number; sets: WorkoutSet[];
  /** Set when the member turned the weight field on or off for this exercise. */
  trackWeight?: boolean;
}
export type PlannedExercise = Partial<Omit<SessionExercise, "sets" | "plannedSets" | "plannedReps">> & { name: string; sets?: number; reps?: number };
export interface PastWorkout { date?: unknown; exercises?: { name?: string; sets?: Partial<WorkoutSet>[] }[] }
export interface LastTime { dateMs: number; sets: { weight: number; reps: number }[] }

const plain = (name?: string) => (name ?? "").trim().toLowerCase().replace(/\s+/g, " ");
/** Barbells, dumbbells, cables and machines need a weight; bodyweight work does not. */
export const usesWeight = (exercise: { equipment?: string; trackWeight?: boolean }) =>
  exercise.trackWeight ?? !!(exercise.equipment && !/body ?weight|none|band|roller|ball/i.test(exercise.equipment));

export const planToSession = (exercises: PlannedExercise[]): SessionExercise[] => exercises.map(ex => {
  const count = Math.min(20, Math.max(1, Math.round(ex.sets || 3))), reps = Math.max(1, ex.reps || 10);
  return { name: ex.name, bodyPart: ex.bodyPart || "", target: ex.target || "", equipment: ex.equipment || "body weight", ...(ex.gifUrl ? { gifUrl: ex.gifUrl } : {}), instructions: ex.instructions || [], secondaryMuscles: ex.secondaryMuscles || [],
    plannedSets: count, plannedReps: reps, restSeconds: Math.max(0, ex.restSeconds ?? 60), sets: Array.from({ length: count }, () => ({ weight: 0, reps, completed: false })) };
});

const when = (date: unknown) => workoutDate(date)?.getTime() ?? 0;
/** What was lifted the last time each exercise was done. */
export function lastTimes(logs: PastWorkout[]): Map<string, LastTime> {
  const found = new Map<string, LastTime>();
  for (const log of logs) for (const exercise of log.exercises ?? []) {
    const key = plain(exercise.name), dateMs = when(log.date), known = found.get(key);
    const sets = (exercise.sets ?? []).filter(set => set.completed !== false && Number(set.reps) > 0).map(set => ({ weight: Number(set.weight) || 0, reps: Number(set.reps) }));
    if (key && sets.length && (!known || dateMs > known.dateMs)) found.set(key, { dateMs, sets });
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

export const BAR = 20;
const PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];
/** Plates for each end of a 20 kg bar, heaviest first. `short` is what these plates can't make up. */
export function platesFor(total: number): { plates: number[]; short: number } | null {
  if (!(total >= BAR) || total > 500) return null;
  let left = (total - BAR) / 2; const plates: number[] = [];
  for (const plate of PLATES) while (left >= plate - 1e-6) { plates.push(plate); left -= plate; }
  return { plates, short: Math.round(left * 200) / 100 };
}

export const doneSets = (exercise: SessionExercise) => exercise.sets.filter(set => set.completed);
export const volumeOf = (exercises: SessionExercise[]) => exercises.reduce((sum, ex) => sum + doneSets(ex).reduce((total, set) => total + set.weight * set.reps, 0), 0);
export const bestSet = (sets: { weight: number; reps: number }[]) => sets.reduce<{ weight: number; reps: number } | null>((best, set) => !best || set.weight > best.weight || (set.weight === best.weight && set.reps > best.reps) ? { weight: set.weight, reps: set.reps } : best, null);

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
/** Lifting time, the rests between sets, and a moment to change over. */
export const planMinutes = (exercises: { sets?: number; restSeconds?: number }[] = []) => Math.round(exercises.reduce((sum, ex) => sum + (ex.sets || 3) * .75 + Math.max(0, (ex.sets || 3) - 1) * (ex.restSeconds ?? 60) / 60 + 1.5, 0));
