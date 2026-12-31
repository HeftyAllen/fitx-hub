import type { CoachAssignment } from "./coaching";
import { timestampMillis } from "./community";

export interface CheckIn { nextDate?: string | null; createdAt?: unknown }
export type Due = { state: "never" | "late" | "today" | "soon" | "fine" | "unplanned"; text: string; order: number };
export const DUE_TONE = { never: "amber", late: "rose", today: "amber", soon: "blue", fine: "mint", unplanned: "blue" } as const;
const dayNumber = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / 864e5);
export const localDay = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/** When a coach should next speak to someone, worked out from the date on their last check-in. */
export function checkInDue(last: CheckIn | undefined, today = localDay()): Due {
  if (!last) return { state: "never", text: "No check-in yet", order: -1 };
  if (!last.nextDate || Number.isNaN(dayNumber(last.nextDate))) {
    const days = Math.max(0, dayNumber(today) - dayNumber(localDay(new Date(timestampMillis(last.createdAt) || Date.now()))));
    return { state: "unplanned", text: days ? `Last spoke ${days} ${days === 1 ? "day" : "days"} ago` : "Checked in today", order: 500 - days };
  }
  const left = dayNumber(last.nextDate) - dayNumber(today);
  if (left < 0) return { state: "late", text: `Check-in ${-left} ${left === -1 ? "day" : "days"} late`, order: left - 1000 };
  if (left === 0) return { state: "today", text: "Check-in today", order: -500 };
  return { state: left <= 3 ? "soon" : "fine", text: `Check-in in ${left} ${left === 1 ? "day" : "days"}`, order: left };
}
export const mostUrgent = (list: CoachAssignment[], last: Record<string, CheckIn | undefined>) => list.map(member => ({ member, due: checkInDue(last[member.id]) })).sort((a, b) => a.due.order - b.due.order || a.member.memberName.localeCompare(b.member.memberName));
