import type { Firestore } from "firebase/firestore";
import { encode, type WireMap } from "./values";

let loading: Promise<typeof import("firebase/firestore")> | undefined;
const sdk = () => (loading ??= import("firebase/firestore"));

export interface Row { path: string; data: WireMap }
export const OWN_COLLECTIONS = ["profile", "workoutPlans", "workoutLogs", "foodLogs", "foodLog", "nutritionLogs", "weightLogs", "measurements", "progressPhotos",
  "personalRecords", "calendarEntries", "mealPlan", "mealPlans", "mealPlanEntries", "groceryList", "joinedChallenges", "libraryOptIns", "xp", "streaks"];
const TOP: [string, string[]][] = [
  ["users", [...OWN_COLLECTIONS, "adminInvites"]], ["admins", []], ["siteSettings", []], ["settingsHistory", []], ["featureFlags", []], ["memberAccess", []],
  ["library_workouts", []], ["library_mealPlans", []], ["announcements", []], ["activityLogs", []], ["supportTickets", ["messages"]],
  ["coachAssignments", ["checkIns", "programmes", "responses"]], ["communityGroups", ["members", "messages", "activities", "responses", "reports"]],
];

/** Reads from the server, never from this device's copy, in pages so large collections arrive complete. */
async function list(db: Firestore, path: string) {
  const { collection, documentId, getDocsFromServer, limit, orderBy, query, startAfter } = await sdk();
  const rows: { path: string; id: string; data: Record<string, unknown> }[] = [];
  for (let last: string | null = null; ;) {
    const page = await getDocsFromServer(query(collection(db, path), orderBy(documentId()), ...(last ? [startAfter(last)] : []), limit(500)));
    rows.push(...page.docs.map(item => ({ path: item.ref.path, id: item.id, data: item.data() })));
    if (page.size < 500) return rows;
    last = page.docs.at(-1)!.id;
  }
}
export function chunks<T extends Row>(rows: T[], bytes = 700_000, count = 200): T[][] {
  const out: T[][] = []; let size = 0;
  for (const row of rows) {
    const next = JSON.stringify(row).length;
    if (!out.length || size + next > bytes || out.at(-1)!.length >= count) { out.push([]); size = 0; }
    out.at(-1)!.push(row); size += next;
  }
  return out;
}

export interface MoveReport { copied: Record<string, number>; total: number; /** Changed in the new version since the last copy, so left alone. */ kept: number; /** Removed in the old version since the last copy. */ gone: number; different: string[]; unreadable: { path: string; reason: string }[] }
type Rpc = (name: string, args: Record<string, unknown>) => Promise<unknown>;

/** Copies everything an administrator can read, then compares every record with what PostgreSQL holds. */
export async function moveEverything(db: Firestore, rpc: Rpc, say: (text: string) => void): Promise<MoveReport> {
  const report: MoveReport = { copied: {}, total: 0, kept: 0, gone: 0, different: [], unreadable: [] }, rows: Row[] = [];
  const take = async (path: string, label: string) => {
    try {
      const found = await list(db, path);
      for (const item of found) try { rows.push({ path: item.path, data: encode(item.data) as WireMap }); } catch (error) { report.unreadable.push({ path: item.path, reason: String((error as Error).message) }); }
      if (found.length) report.copied[label] = (report.copied[label] ?? 0) + found.length;
      return found.map(item => item.id);
    } catch (error) { report.unreadable.push({ path, reason: (error as { code?: string }).code ? `${(error as { code: string }).code}: ${(error as Error).message}` : String(error) }); return []; }
  };
  const people = new Set<string>();
  for (const [top, children] of TOP) {
    say(`Reading ${top}…`);
    const ids = await take(top, top);
    // An invited or paying person may exist without a directory entry.
    if (top === "users" || top === "admins" || top === "memberAccess") ids.forEach(id => people.add(id));
    for (let start = 0; start < ids.length; start += 5) {
      await Promise.all(ids.slice(start, start + 5).flatMap(id => children.map(child => take(`${top}/${id}/${child}`, `${top} / ${child}`))));
      if (children.length) say(`Reading ${top}: ${Math.min(start + 5, ids.length)} of ${ids.length}`);
    }
  }
  say("Reading community memberships…");
  for (const id of people) await take(`communityMemberships/${id}/groups`, "communityMemberships / groups");
  const groups = chunks(rows);
  for (const [index, group] of groups.entries()) { say(`Saving ${index + 1} of ${groups.length}`); await rpc("fitx_import", { rows: group }); }
  for (const [index, group] of groups.entries()) {
    say(`Checking ${index + 1} of ${groups.length}`);
    const answer = await rpc("fitx_import", { rows: group, verify_only: true }) as { different: string[]; kept?: string[] }; report.different.push(...answer.different); report.kept += answer.kept?.length ?? 0;
  }
  // Only when everything could be read. A collection that failed to load would look like one that was emptied.
  if (!report.unreadable.length && rows.length) { say("Removing what was deleted…"); report.gone = await rpc("fitx_import_gone", { still_there: rows.map(row => row.path) }) as number; }
  report.total = rows.length;
  return report;
}

/** For anyone the admin copy missed: brings their own records across before the app decides they are new. */
export async function bringOwnData(open: () => Promise<Firestore>, uid: string, rpc: Rpc) {
  const flag = `fitx-moved:${uid}`;
  try { if (localStorage.getItem(flag)) return; } catch { /* checked again next time */ }
  const [mine] = await rpc("fitx_get", { paths: [`users/${uid}/profile/data`] }) as { data?: unknown }[];
  if (!mine?.data) {
    const db = await open(), { doc, getDocFromServer } = await sdk();
    const [summary, profile] = await Promise.all([getDocFromServer(doc(db, "users", uid)), getDocFromServer(doc(db, "users", uid, "profile", "data"))]);
    if (summary.exists() || profile.exists()) {
      const rows: Row[] = summary.exists() ? [{ path: `users/${uid}`, data: encode(summary.data()) as WireMap }] : [];
      for (const child of OWN_COLLECTIONS) for (const item of await list(db, `users/${uid}/${child}`)) rows.push({ path: item.path, data: encode(item.data) as WireMap });
      // The profile goes last: its presence is what marks the move as finished.
      const last = rows.filter(row => row.path.includes("/profile/")), groups = [...chunks(rows.filter(row => !last.includes(row))), last].filter(group => group.length);
      for (const group of groups) await rpc("fitx_bring_own", { rows: group });
    }
  }
  try { localStorage.setItem(flag, "1"); } catch { /* checked again next time */ }
}
