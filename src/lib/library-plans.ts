import { startingAmounts, toPlanExercise, type Amounts, type PlanExercise } from "./training";

/** Plans coaches publish for every member. `days` is how each day reads, and `plan` is what it is made of. */
export interface LibraryItem { name: string; meta?: string; detail?: string; exercise?: { bodyPart: string; target: string; equipment: string } & Amounts }
export interface LibraryDay { title: string; items: LibraryItem[] }
export interface LibraryPlan { id: string; title: string; description?: string | null; status: "draft" | "published"; days?: string[]; plan?: LibraryDay[]; exercises?: unknown[]; createdBy?: string | null }

export const amountText = ({ sets, reps, timed }: Pick<Amounts, "sets" | "reps" | "timed">) => `${sets} x ${reps}${timed ? " sec" : ""}`;
export function exerciseItem(name: string, bodyPart: string, target: string, equipment: string): LibraryItem {
  const { sets, reps, restSeconds, timed, sides } = startingAmounts({ name, equipment });
  return { name, meta: target, exercise: { bodyPart, target, equipment, sets, reps, restSeconds, ...(timed ? { timed } : {}), ...(sides ? { sides } : {}) } };
}
export function dayText(day: LibraryDay, index: number) {
  const head = `Day ${index + 1}${day.title.trim() ? `, ${day.title.trim()}` : ""}`, body = day.items.map(item => item.exercise ? `${item.name} ${amountText(item.exercise)}` : item.meta ? `${item.name} (${item.meta})` : item.name).join(", ");
  return body ? `${head}: ${body}` : head;
}
/** One workout for each day, ready to start. Plans from before exercises were kept give nothing. */
export function libraryWorkouts(plan: LibraryPlan): { id: string; name: string; exercises: PlanExercise[] }[] {
  const days = (plan.plan ?? []).map((day, index) => ({ day, index, items: day.items.filter(item => item.exercise) })).filter(({ items }) => items.length);
  return days.map(({ day, index, items }) => ({ id: `${plan.id}_${index + 1}`, name: days.length > 1 ? `${plan.title}: ${day.title.trim() || `Day ${index + 1}`}` : plan.title,
    exercises: items.map((item, i) => toPlanExercise({ id: `library_${plan.id}_${index + 1}_${i + 1}`, name: item.name, bodyPart: item.exercise!.bodyPart, target: item.exercise!.target, equipment: item.exercise!.equipment }, item.exercise)) }));
}
