import { addDoc, collection, doc, getDocs, Timestamp, updateDoc } from "@/lib/data/firestore";
import { db } from "@/lib/firebase";
import { timingFor } from "@/lib/holds";
import { localDay } from "@/lib/member-metrics";
export { planMinutes } from "@/lib/workout";

export interface CatalogExercise { id: string; name: string; gifUrl?: string; bodyPart: string; equipment: string; target: string; instructions?: string[]; secondaryMuscles?: string[] }
export interface PlanExercise extends CatalogExercise { sets: number; reps: number; restSeconds: number; timed?: boolean; sides?: boolean; photo?: string }
export interface WorkoutPlan { id: string; name: string; exercises: PlanExercise[]; /** "library" when a coach made it. */ source?: string; createdAt?: { seconds?: number }; days?: string[] }
export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** Muscles for an exercise someone writes themselves, with the body part and target the service would use. */
export const OWN_MUSCLES: [string, string, string][] = [["Chest", "chest", "pectorals"], ["Back", "back", "upper back"], ["Shoulders", "shoulders", "delts"], ["Upper arms", "upper arms", "arms"], ["Forearms", "lower arms", "forearms"], ["Core", "waist", "abs"], ["Thighs", "upper legs", "quads"], ["Hamstrings", "upper legs", "hamstrings"], ["Glutes", "upper legs", "glutes"], ["Calves", "lower legs", "calves"], ["Cardio", "cardio", "cardiovascular system"], ["Neck", "neck", "neck"]];
/** The one that fits an exercise the service knows. */
export const ownMuscle = ({ bodyPart, target }: { bodyPart: string; target: string }) => (OWN_MUSCLES.find(row => row[1] === bodyPart && row[2] === target) ?? OWN_MUSCLES.find(row => row[1] === bodyPart && (bodyPart !== "upper legs" || row[0] === (/abductor/.test(target) ? "Glutes" : "Thighs"))) ?? OWN_MUSCLES[0])[0];
/** Kit that is worth finding but nobody picks for an exercise of their own. */
export const MORE_EQUIPMENT: [string, string][] = [["stability ball", "Exercise ball"], ["roller", "Foam roller"], ["rope", "Rope"], ["assisted", "With a partner"]];
/** The service has a few names for the same kit. */
const SAME: Record<string, string> = { "olympic barbell": "barbell", "resistance band": "band", "bosu ball": "stability ball" };
export const gearId = (equipment = "") => SAME[equipment] ?? equipment;
export const EQUIPMENT: [string, string][] = [["body weight", "No equipment"], ["barbell", "Barbell"], ["dumbbell", "Dumbbells"], ["ez barbell", "EZ bar"], ["kettlebell", "Kettlebell"], ["trap bar", "Trap bar"], ["cable", "Cable"], ["leverage machine", "Machine"], ["smith machine", "Smith machine"], ["band", "Band"], ["medicine ball", "Medicine ball"], ["weighted", "Added weight"]];

export type Amounts = Pick<PlanExercise, "sets" | "reps" | "restSeconds" | "timed" | "sides">;
/** Where an exercise starts: holds and stretches on a timer, everything else on three sets of ten. */
export const startingAmounts = (exercise: { name?: string; equipment?: string }): Amounts => {
  const found = timingFor(exercise);
  return !found ? { sets: 3, reps: 10, restSeconds: 60 } : { sets: found.stretch ? 2 : 3, reps: found.seconds, restSeconds: found.stretch ? 15 : 45, timed: true, ...(found.sides ? { sides: true } : {}) };
};
/** Keeps the steps with the plan, so the guide also works without a signal. */
export const toPlanExercise = (exercise: CatalogExercise, { sets, reps, restSeconds, timed, sides }: Amounts = startingAmounts(exercise)): PlanExercise => ({
  id: String(exercise.id), name: exercise.name, bodyPart: exercise.bodyPart ?? "", equipment: exercise.equipment ?? "", target: exercise.target ?? "", sets, reps, restSeconds, ...(timed === undefined ? {} : { timed }), ...(timed && sides ? { sides } : {}),
  ...(exercise.gifUrl ? { gifUrl: exercise.gifUrl } : {}), ...(exercise.instructions?.length ? { instructions: exercise.instructions.slice(0, 12) } : {}), ...(exercise.secondaryMuscles?.length ? { secondaryMuscles: exercise.secondaryMuscles.slice(0, 8) } : {}) });
/** The coming dates for the chosen weekdays, today included, in the member's own time zone. */
export function trainingDates(days: string[], weeks: number, from = new Date()) {
  const wanted = new Set(days.map(day => (DAYS.indexOf(day) + 1) % 7)), dates: string[] = [];
  for (let i = 0; i < weeks * 7; i++) { const date = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i, 12); if (wanted.has(date.getDay())) dates.push(localDay(date)); }
  return dates;
}
const plans = (uid: string) => collection(db, "users", uid, "workoutPlans");
export const createPlan = async (uid: string, plan: Omit<WorkoutPlan, "id" | "createdAt">) => (await addDoc(plans(uid), { ...plan, createdAt: Timestamp.now() })).id;
export const updatePlan = (uid: string, id: string, plan: Partial<Omit<WorkoutPlan, "id">>) => updateDoc(doc(plans(uid), id), plan);
/** Puts the plan on each coming training day. Days that already have it are left alone, so saving twice never doubles up. */
export async function scheduleInCalendar(uid: string, planId: string, planName: string, days: string[], weeks: number) {
  const entries = collection(db, "users", uid, "calendarEntries"), there = new Set((await getDocs(entries)).docs.map(item => item.data()).filter(entry => entry.planId === planId).map(entry => entry.date));
  const missing = trainingDates(days, weeks).filter(date => !there.has(date));
  await Promise.all(missing.map(date => addDoc(entries, { date, planId, planName, completed: false, createdAt: Timestamp.now() })));
  return missing.length;
}
