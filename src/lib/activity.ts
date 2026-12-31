import { addDoc, collection, serverTimestamp } from "@/lib/data/firestore";
import { auth, db } from "@/lib/firebase";

/** Every event the trail can hold, in the words the team sees. Never put a member's measurements or notes in one. */
export const ACTIVITY_LABELS = {
  "auth.login": "Signed in",
  "auth.signup": "Created an account",
  "auth.logout": "Signed out",
  "account.consent": "Agreed to the terms and privacy policy",
  "account.delete": "Deleted their account",
  "workout.create": "Created a workout plan",
  "workout.complete": "Finished a workout",
  "run.complete": "Finished a run, walk or ride",
  "run.delete": "Deleted a run, walk or ride",
  "plan.create": "Created a workout plan",
  "plan.delete": "Deleted a workout plan",
  "meal.log": "Logged food",
  "meal.plan": "Made a meal plan",
  "progress.weight": "Logged their weight",
  "progress.measurements": "Logged measurements",
  "progress.photo": "Added a progress photo",
  "record.add": "Added a personal record",
  "admin.role.change": "Changed a team role",
  "admin.invite.send": "Invited someone to the team",
  "admin.user.suspend": "Suspended or reinstated a member",
  "admin.user.delete": "Deleted a member's data",
  "admin.announcement.send": "Sent an announcement",
  "admin.flag.toggle": "Changed an advanced flag",
  "admin.settings.update": "Changed settings",
  "admin.branding.publish": "Published the brand",
  "admin.access.publish": "Published feature access",
  "admin.membership.update": "Changed a membership",
  "admin.membership.revoke": "Ended a membership",
  "admin.payment.stop": "Stopped a member's card payments",
  "payment.start": "Opened the payment page",
  "payment.stop": "Stopped their card payments",
  "payment.day": "Changed the day their plan renews",
  "library.plan.create": "Created a library plan",
  "library.plan.publish": "Published a library plan",
  "library.plan.delete": "Deleted a library plan",
  "library.plan.optIn": "Joined a library plan",
  "coach.join": "Connected with a coach",
  "coach.leave": "Left their coach",
  "coach.end": "Stopped coaching a member",
  "support.ticket.open": "Opened a support ticket",
  "support.ticket.reply": "Replied to a support ticket",
  "app.error": "Something broke",
} as const;
export type ActivityAction = keyof typeof ACTIVITY_LABELS;
export const activityLabel = (action: string) => ACTIVITY_LABELS[action as ActivityAction] ?? action.replace(/[._]/g, " ");

export async function logActivity(action: ActivityAction, meta: Record<string, any> = {}) {
  const u = auth.currentUser;
  if (!u) return;
  try {
    await addDoc(collection(db, "activityLogs"), {
      userId:    u.uid,
      userEmail: u.email ?? null,
      action,
      meta,
      createdAt: serverTimestamp(),
      userAgent: typeof navigator !== "undefined" ? navigator.userAgent : null,
    });
  } catch (e) {
    console.warn("[activity] log failed", e);
  }
}

/** Browser noise and lost connections, which nobody can act on. */
const IGNORED = /ResizeObserver loop|^Script error\.?$|network|failed to fetch|load failed|offline|aborted|timed? ?out|unavailable/i;
const MAX_ERRORS = 10;
/** Decides which faults reach the trail: each one once per visit, and never a flood. */
export function errorReporter(send: (meta: { message: string; page: string }) => void) {
  const seen = new Set<string>();
  return (error: unknown, page: string) => {
    const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "";
    // An error can repeat what someone typed, so anything like an email or a long number is left out.
    const message = raw.replace(/[^\s@"']+@[^\s@"']+/g, "[email]").replace(/\d{6,}/g, "[number]").trim().slice(0, 200);
    if (!message || IGNORED.test(message) || seen.size >= MAX_ERRORS || seen.has(message)) return;
    seen.add(message);
    send({ message, page });
  };
}
// A page can break before the saved sign-in has loaded, so wait to know who it happened to.
const report = errorReporter(meta => void auth.authStateReady().then(() => logActivity("app.error", meta)));
export const reportError = (error: unknown) => { if (navigator.onLine) report(error, window.location.pathname.replace(import.meta.env.BASE_URL.replace(/\/$/, ""), "") || "/"); };
export function watchForErrors() {
  window.addEventListener("error", event => reportError(event.error ?? event.message));
  window.addEventListener("unhandledrejection", event => reportError(event.reason));
}
