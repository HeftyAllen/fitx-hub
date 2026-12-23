import { format, startOfWeek } from "date-fns";
import type { Ingredient } from "./meal-builder";

/**
 * One weekly plan from two sources: meals generated in Nutrition (one saved entry per day) and meals typed
 * into the Meal planner (one saved grid per week). What a member typed or removed always wins.
 */
export const PLAN_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export const PLAN_MEALS = ["Breakfast", "Lunch", "Dinner", "Snack"] as const;
export type PlanMeal = typeof PLAN_MEALS[number];
export interface PlanCell { title: string; calories?: number; removed?: boolean }
export type WeekCells = Record<string, PlanCell | undefined>;
export interface GeneratedMeal { id: number; title: string; image?: string; readyInMinutes?: number; portions?: number; ingredients?: Ingredient[] }
export interface GeneratedDay { date: string; meals?: GeneratedMeal[]; nutrients?: unknown }
export interface PlannedMeal { meal: PlanMeal; cell: PlanCell; generated?: GeneratedMeal }

export const weekKey = (date: Date) => format(startOfWeek(date, { weekStartsOn: 1 }), "yyyy-'W'II");
export const cellKey = (day: string, meal: PlanMeal) => `${day}-${meal}`;
const dayName = (date: Date) => PLAN_DAYS[(date.getDay() + 6) % 7];

export function mealsForDay(date: Date, cells: WeekCells | undefined, generated: GeneratedDay[]): PlannedMeal[] {
  const made = generated.filter(day => day.date === format(date, "yyyy-MM-dd")).flatMap(day => day.meals ?? []);
  return PLAN_MEALS.flatMap((meal, index): PlannedMeal[] => {
    const own = cells?.[cellKey(dayName(date), meal)];
    if (own?.removed) return [];
    if (own?.title) return [{ meal, cell: own }];
    return made[index] ? [{ meal, cell: { title: made[index].title }, generated: made[index] }] : [];
  });
}

/** The grid to save after a slot changes. Removing a generated meal is remembered, or it would come straight back. */
export function changeCell(cells: WeekCells, key: string, next: PlanCell | null, isGenerated: boolean): WeekCells {
  const { [key]: _old, ...rest } = cells;
  if (next) return { ...rest, [key]: next };
  return isGenerated ? { ...rest, [key]: { title: "", removed: true } } : rest;
}
