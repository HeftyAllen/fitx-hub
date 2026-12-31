import { activityLabel } from "./activity";
import { ROLE_META, type AdminRole } from "./permissions";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface TrailEvent { id: string; userId: string; userEmail?: string | null; action: string; meta?: any; at: number }
export type Names = (uid: string) => string | undefined;
export type Kind = "training" | "food" | "progress" | "account" | "community" | "team" | "fault";
export const KINDS: Record<Kind, string> = { training: "Training", food: "Food", progress: "Progress", account: "Accounts", community: "Support and payments", team: "Team changes", fault: "Faults" };
const FIRST: Record<string, Kind> = { workout: "training", run: "training", plan: "training", library: "training", meal: "food", progress: "progress", record: "progress", auth: "account", account: "account", support: "community", coach: "community", payment: "community", admin: "team", app: "fault" };
export const kindOf = (action: string): Kind => action.startsWith("library.plan.") && action !== "library.plan.optIn" ? "team" : FIRST[action.split(".")[0]] ?? "account";

/** A whole sentence without the person's name in front, such as "made Ann a coach". */
export function sentence({ action, meta = {} }: Pick<TrailEvent, "action" | "meta">, names: Names): string {
  const who = names(meta?.uid ?? meta?.memberId ?? "") ?? "a member who has left", role = meta?.role && meta.role !== "none" ? ROLE_META[meta.role as AdminRole]?.label.toLowerCase() ?? meta.role : null, about = meta?.title ? ` “${meta.title}”` : "";
  const an = (word: string) => `${/^[aeiou]/.test(word) ? "an" : "a"} ${word}${word === "support staff" ? " member" : ""}`;
  switch (action) {
    case "admin.role.change": return role ? `made ${who} ${an(role)}` : `took ${who} off the team`;
    case "admin.invite.send": return `invited ${who} to join${role ? ` as ${an(role)}` : " the team"}`;
    case "admin.user.suspend": return `${meta?.suspended === false ? "let" : "suspended"} ${who}${meta?.suspended === false ? " back in" : ""}`;
    case "admin.user.delete": return "deleted a member's data";
    case "admin.membership.update": return `changed ${who}'s plan`;
    case "admin.membership.revoke": return `moved ${who} to Free`;
    case "admin.payment.stop": return `stopped ${who}'s card payments`;
    case "admin.settings.update": return meta?.category ? `changed settings (${String(meta.category).toLowerCase()})` : "changed settings";
    case "coach.join": return `connected with ${who} as their coach`;
    case "coach.leave": return `stopped training with ${who}`;
    case "coach.end": return `stopped coaching ${who}`;
    case "app.error": return "hit a fault";
    default: { const label = activityLabel(action); return `${label[0].toLowerCase()}${label.slice(1)}${about}`; }
  }
}
export interface Visit { id: string; userId: string; userEmail?: string | null; from: number; to: number; lines: { text: string; count: number; kind: Kind; at: number; event: TrailEvent }[] }
const GAP = 30 * 60_000;
/** One person's actions close together become one entry, and the same thing done again becomes a count. Newest first. */
export function visits(events: TrailEvent[], names: Names): Visit[] {
  const list: Visit[] = [], open = new Map<string, Visit>();
  for (const event of events) {
    let visit = open.get(event.userId);
    if (!visit || visit.from - event.at > GAP || new Date(visit.from).toDateString() !== new Date(event.at).toDateString()) { visit = { id: event.id, userId: event.userId, userEmail: event.userEmail, from: event.at, to: event.at, lines: [] }; open.set(event.userId, visit); list.push(visit); }
    const text = sentence(event, names), same = visit.lines.find(line => line.text === text && line.event.action !== "app.error"); visit.from = event.at;
    if (same) same.count++; else visit.lines.push({ text, count: 1, kind: kindOf(event.action), at: event.at, event });
  }
  return list;
}
export interface Fault { key: string; message: string; page: string; count: number; people: string[]; first: number; last: number }
/** The same fault from many people is one problem to fix. The most recent is first. */
export function faults(events: TrailEvent[]): Fault[] {
  const found = new Map<string, Fault>();
  for (const event of events) {
    if (event.action !== "app.error") continue;
    const message = String(event.meta?.message ?? "Unknown fault"), page = String(event.meta?.page ?? ""), key = `${message}\n${page}`, fault = found.get(key);
    if (!fault) { found.set(key, { key, message, page, count: 1, people: [event.userId], first: event.at, last: event.at }); continue; }
    fault.count++; fault.first = Math.min(fault.first, event.at); fault.last = Math.max(fault.last, event.at); if (!fault.people.includes(event.userId)) fault.people.push(event.userId);
  }
  return [...found.values()].sort((a, b) => b.last - a.last);
}
/** How many different people did something on each day, oldest day first. */
export function peoplePerDay(events: TrailEvent[], days: number, now = new Date()) {
  const list = Array.from({ length: days }, (_, i) => { const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1 - i)); return { day: day.toDateString(), date: day, people: new Set<string>(), events: 0 }; }), at = new Map(list.map(item => [item.day, item]));
  for (const event of events) { const item = at.get(new Date(event.at).toDateString()); if (item) { item.people.add(event.userId); item.events++; } }
  return list.map(({ people, ...item }) => ({ ...item, people: people.size }));
}
