import { helped } from "./equipment";
import { LBS_PER_KG } from "./units";

export interface SavedRecord { exerciseName?: string; category?: string; value?: number; unit?: string }
export interface NewRecord { id: string; exerciseName: string; category: "strength"; value: number; unit: "kg"; notes: string }
type LoggedExercise = { name: string; equipment?: string; timed?: boolean; sets: { weight: number; reps: number; completed: boolean }[] };
const same = (name?: string) => (name ?? "").trim().toLowerCase().replace(/\s+/g, " ");

/** The heaviest finished set of each exercise, when it beats everything saved before. A machine that helps gets easier with more on it, so it has no heaviest. */
export function findNewRecords(workoutId: string, exercises: LoggedExercise[], saved: SavedRecord[]): NewRecord[] {
  const best = new Map<string, { name: string; weight: number; reps: number }>();
  for (const exercise of exercises) for (const set of exercise.timed || helped(exercise) ? [] : exercise.sets) {
    const key = same(exercise.name), top = best.get(key);
    if (!set.completed || !(set.weight > 0) || !key) continue;
    if (!top || set.weight > top.weight || (set.weight === top.weight && set.reps > top.reps)) best.set(key, { name: exercise.name.trim(), weight: set.weight, reps: set.reps });
  }
  return [...best].flatMap(([key, top]) => {
    const before = Math.max(0, ...saved.filter(record => record.category === "strength" && same(record.exerciseName) === key)
      .map(record => (Number(record.value) || 0) / (record.unit === "lbs" ? LBS_PER_KG : 1)));
    if (top.weight <= before + 0.05) return [];
    // The same workout always gives the same id, so syncing it twice cannot add a record twice.
    return [{ id: `${workoutId}-${key.replace(/[^a-z0-9]+/g, "-").slice(0, 60)}`, exerciseName: top.name, category: "strength" as const, value: top.weight, unit: "kg" as const, notes: `${top.weight} kg × ${top.reps} from a workout` }];
  });
}
