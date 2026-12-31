import { auth } from "@/lib/firebase";
import { appRouteUrl } from "@/lib/app-paths";
import { databaseCall } from "@/lib/data/live";

export interface CoachCode { code: string; open: boolean }
/** "ready" may join, "joined" already has, and the rest say why not. */
export interface Invitation { state: "ready" | "joined" | "self" | "team" | "full" | "wait" | "unknown"; name?: string }
const ask = <T,>(name: string, args: Record<string, unknown> = {}) => databaseCall(auth)(`fitx_coach_${name}`, args) as Promise<T>;
export const coachCodes = {
  mine: (action: "show" | "new" | "open" | "close" = "show") => ask<CoachCode>("code", { p_action: action }),
  all: () => ask<(CoachCode & { coach: string })[]>("codes"),
  peek: (code: string) => ask<Invitation>("peek", { p_code: code }),
  join: (code: string, goal: string) => ask<Invitation>("join", { p_code: code, p_goal: goal }),
  end: (assignment: string) => ask<null>("end", { p_assignment: assignment }),
  goal: (assignment: string, goal: string) => ask<null>("goal", { p_assignment: assignment, p_goal: goal }),
};
export const cleanCode = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
/** Two halves are easier to read out loud. */
export const showCode = (code: string) => code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
export const joinLink = (code: string) => appRouteUrl(`join/${code}`);
export const inviteText = (app: string, code: string, coach?: string) => `${coach ? `It's ${coach}. ` : ""}Train with me on ${app}. Open this link to connect: ${joinLink(code)}\nOr type my coach code in the app: ${showCode(code)}`;

/** Someone new signs up and fills in their profile between opening the invitation and answering it, so it waits here for a day. */
const KEY = "fitx-invitation";
export function keepInvitation(code: string) { try { localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() })); } catch { /* they can type the code */ } }
export function dropInvitation() { try { localStorage.removeItem(KEY); } catch { /* it runs out by itself */ } }
/** Where to go after signing in when an invitation is waiting. */
export function waitingInvitation(now = Date.now()): string | null {
  try { const { code, at } = JSON.parse(localStorage.getItem(KEY) || "{}"); return typeof code === "string" && cleanCode(code) === code && code.length === 6 && now - at < 864e5 ? `/join/${code}` : null; } catch { return null; }
}
