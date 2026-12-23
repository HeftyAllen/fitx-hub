/**
 * A diary day can exist without a food list: logging water first saves only
 * `{ date, water }`. Always read a saved day through this so callers get a list.
 */
export interface DayLogData<Food> {
  date: string;
  foods: Food[];
  water: number;
}

export function toDayLog<Food>(date: string, saved?: unknown): DayLogData<Food> {
  const day = (saved && typeof saved === "object" ? saved : {}) as Partial<DayLogData<Food>>;
  return {
    date,
    foods: Array.isArray(day.foods) ? day.foods : [],
    water: typeof day.water === "number" ? day.water : 0,
  };
}
