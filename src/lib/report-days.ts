export interface Bucket { day: string; count: number }
export const dayOf = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/** One entry for every date from `from` to `to`, including the days when nothing happened. */
export function everyDay(dates: Date[], from: Date, to: Date): Bucket[] {
  const counts = new Map<string, number>();
  for (const date of dates) counts.set(dayOf(date), (counts.get(dayOf(date)) ?? 0) + 1);
  const days: Bucket[] = [], last = dayOf(to);
  // Midday, so a clock change can't skip or repeat a date.
  for (const at = new Date(from.getFullYear(), from.getMonth(), from.getDate(), 12); dayOf(at) <= last; at.setDate(at.getDate() + 1)) days.push({ day: dayOf(at), count: counts.get(dayOf(at)) ?? 0 });
  return days;
}
