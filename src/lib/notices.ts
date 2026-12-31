import { CalendarCheck2, Crown, Dumbbell, Flame, GraduationCap, Heart, LifeBuoy, Megaphone, MessageCircle, Sparkles, Trophy, UserPlus, Wallet, type LucideIcon } from "lucide-react";
import { auth } from "@/lib/firebase";
import { databaseCall } from "@/lib/data/live";
import { localDay } from "@/lib/member-metrics";
import { showDistance, unitName } from "@/lib/run/stats";
import { safeExternalUrl } from "@/lib/site-settings";
import { countOf, type UnitSystem } from "@/lib/units";

export type Group = "people" | "coach" | "training" | "news";
export const GROUPS: Record<Group, string> = { people: "Community", coach: "Coach", training: "Training", news: "Kilojoy" };
/** Something that happened, as the database tells it. */
export interface RawNotice { id: string; what: string; at: string; title?: string; text?: string; label?: string; url?: string; tone?: string; post?: string; count?: number; by?: { uid: string; name: string; photo: string }; kind?: string; name?: string; value?: number | string; unit?: string; minutes?: number; metres?: number; ends?: string }
/** The same thing, as a person reads it. `to` is where a tap goes. */
export interface Notice { id: string; at: number; group: Group; title: string; text?: string; to?: string; out?: string; icon: LucideIcon; tone: string; face?: { name: string; photo: string } }
/** What someone read and cleared. "Before" covers everything up to that moment, so the lists stay short. */
export interface InboxState { read: string[]; gone: string[]; readBefore: number; goneBefore: number }
export const NO_STATE: InboxState = { read: [], gone: [], readBefore: 0, goneBefore: 0 };
export interface Choices { workoutReminders?: boolean; community?: boolean; weeklySummary?: boolean }

export const fetchNotices = () => databaseCall(auth)("fitx_notices", { p_today: localDay(new Date()) }) as Promise<RawNotice[]>;
const list = (value: unknown) => Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
export const readState = (raw?: Record<string, unknown>): InboxState => ({ read: list(raw?.read), gone: list(raw?.gone), readBefore: Number(raw?.readBefore) || 0, goneBefore: Number(raw?.goneBefore) || 0 });
/** Only what is still on the list is worth remembering. */
export const keepIds = (ids: string[], shown: { id: string }[]) => { const there = new Set(shown.map(item => item.id)); return [...new Set(ids)].filter(id => there.has(id)); };

const first = (name = "") => name.split(" ")[0] || "Someone";
export function noticeOf(raw: RawNotice, { units, plan }: { units: UnitSystem; plan: string }): Notice | null {
  const base = { id: raw.id, at: Date.parse(raw.at) }, face = raw.by && { name: raw.by.name, photo: raw.by.photo }, name = raw.by?.name ?? "Someone", post = raw.post ? `/community?post=${raw.post}` : "/community";
  switch (raw.what) {
    case "announcement": { const url = raw.url?.trim() ?? "", inside = /^\/(?!\/)/.test(url); return { ...base, group: "news", title: raw.title || "News", text: raw.text, icon: Megaphone, tone: raw.tone === "critical" ? "rose" : raw.tone === "warning" ? "amber" : raw.tone === "success" ? "mint" : "blue", ...(inside ? { to: url } : url && safeExternalUrl(url) ? { out: url } : {}) }; }
    case "cheer": { const others = (raw.count ?? 1) - 1; return { ...base, group: "people", title: `${name}${others > 0 ? ` and ${others === 1 ? "1 other" : `${others} others`}` : ""} cheered your ${raw.kind === "run" ? "run" : raw.kind === "workout" ? "workout" : "post"}`, to: post, icon: Heart, tone: "rose", face }; }
    case "comment": return { ...base, group: "people", title: `${name} commented`, text: raw.text, to: post, icon: MessageCircle, tone: "blue", face };
    case "follow": return { ...base, group: "people", title: `${name} started following you`, to: `/community?person=${raw.by?.uid}`, icon: UserPlus, tone: "violet", face };
    case "nudge": return { ...base, group: "people", title: `${name} cheered you on while you trained`, to: `/community?person=${raw.by?.uid}`, icon: Flame, tone: "amber", face };
    case "support": return { ...base, group: "news", title: "We answered your question", text: raw.text || raw.title, to: "/support", icon: LifeBuoy, tone: "cyan" };
    case "coach": return { ...base, group: "coach", title: `${raw.name ? first(raw.name) : "Your coach"} sent you ${raw.kind === "class" ? "a class" : raw.kind === "nutrition" ? "a food plan" : "a workout"}`, text: raw.title, to: "/coaching", icon: GraduationCap, tone: "violet" };
    case "plan": return { ...base, group: "training", title: `${raw.title} is on today`, text: raw.count ? `${countOf(raw.count, "exercise")}, whenever you're ready.` : "Whenever you're ready.", to: "/workout-planner", icon: Dumbbell, tone: "blue" };
    case "record": return { ...base, group: "training", title: "New personal record", text: `${raw.title}${raw.value ? `, ${raw.value} ${raw.unit ?? ""}`.trimEnd() : ""}`, to: "/records", icon: Trophy, tone: "amber" };
    case "week": return { ...base, group: "training", title: `Last week: ${countOf(raw.count ?? 0, "workout")}`, text: [raw.minutes ? `${raw.minutes} minutes` : "", raw.metres && raw.metres >= 500 ? `${showDistance(raw.metres, units, 1)} ${unitName(units)} on your feet` : ""].filter(Boolean).join(" and ") || "A new week starts today.", to: "/progress", icon: CalendarCheck2, tone: "mint" };
    case "trial_soon": return { ...base, group: "news", title: `Your free days of ${plan} are almost over`, text: `They end on ${new Date(raw.ends!).toLocaleDateString("en-ZA", { weekday: "long", day: "numeric", month: "long" })}. Then you move to Free, and nothing is charged.`, to: "/membership", icon: Crown, tone: "amber" };
    case "trial_over": return { ...base, group: "news", title: `Your free days of ${plan} are over`, text: "You're on Free now. Everything you saved is still here.", to: "/membership", icon: Crown, tone: "amber" };
    case "pay": return { ...base, group: "news", title: "Your payment didn't go through", text: "Pay again to keep your plan. You weren't charged.", to: "/membership", icon: Wallet, tone: "rose" };
    // Something a newer version of the app knows about.
    default: return null;
  }
}
/** The first thing under a new member's bell. */
export const welcomeNotice = (joined: number, app: string): Notice => ({ id: "welcome", at: joined, group: "news", title: `Welcome to ${app}`, text: "Start with an easy workout. No plan needed, just press start.", to: "/workout-planner?tab=ready", icon: Sparkles, tone: "blue" });

const wanted = (notice: Notice, choices: Choices) => notice.id.startsWith("week_") ? choices.weeklySummary !== false : notice.group === "people" ? choices.community !== false : notice.group === "training" ? choices.workoutReminders !== false : true;
/** Puts it all together: what is still there, what is new, newest first. */
export function inbox(items: Notice[], state: InboxState, choices: Choices = {}, joined = 0): (Notice & { read: boolean })[] {
  const read = new Set(state.read), gone = new Set(state.gone);
  return items.filter(item => !gone.has(item.id) && item.at > state.goneBefore && wanted(item, choices)
    // News from before someone signed up was never meant for them.
    && !(item.id.startsWith("ann_") && item.at < joined)).sort((a, b) => b.at - a.at).map(item => ({ ...item, read: read.has(item.id) || item.at <= state.readBefore }));
}
/** "now", "5 min", "3 h", then the day. */
export function howLong(at: number, now = Date.now()) {
  const minutes = Math.floor((now - at) / 6e4); if (minutes < 1) return "now"; if (minutes < 60) return `${minutes} min`; if (minutes < 1440 && localDay(new Date(at)) === localDay(new Date(now))) return `${Math.floor(minutes / 60)} h`;
  if (localDay(new Date(at)) === localDay(new Date(now - 864e5))) return "Yesterday"; return new Date(at).toLocaleDateString("en-ZA", { day: "numeric", month: "short" });
}
