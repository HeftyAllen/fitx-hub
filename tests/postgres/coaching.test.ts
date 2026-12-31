import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { createDatabase, type TestDatabase } from "./harness";

let db: TestDatabase;
beforeAll(async () => { db = await createDatabase("fitx_coaching_test"); });
afterAll(() => db.close());
const add = (path: string, data: object) => db.pool.query("insert into fitx.docs (path, parent, id, data) values ($1, regexp_replace($1, '/[^/]+$', ''), regexp_replace($1, '^.*/', ''), $2) on conflict (path) do update set data = excluded.data", [path, JSON.stringify(data)]);
const read = async (path: string) => (await db.pool.query("select data from fitx.docs where path = $1", [path])).rows[0]?.data;
const ask = (who: string | null, name: string, args: Record<string, unknown> = {}) => db.call(who, `fitx_${name}`, args) as Promise<any>;
const no = { code: "permission-denied" }, bad = { code: "invalid-argument" };
const access = (features: object) => add("siteSettings/access", { features });
const code = async (who = "coach") => (await ask(who, "coach_code")).code as string;
const RECIPE = { title: "Coach's chicken pap", note: "", type: "main course", minutes: 30, servings: 2, ingredients: [{ t: "200 g chicken breast", n: "Chicken breast", g: 200, q: 200, u: "g" }], steps: ["Cook the chicken.", "Serve on pap."], per: [420, 40, 45, 8, 3], diets: [], contains: [], photo: "" };
const save = async (who: string, more: object = {}, everyone = false, published = true, id = randomUUID()) => { await ask(who, "recipe_save", { p_id: id, p_data: JSON.stringify({ ...RECIPE, ...more }), p_everyone: everyone, p_published: published }); return id; };
const titles = async (who: string, mine = false) => (await ask(who, "recipes", { p_mine: mine })).map((row: any) => row.data.title).sort();

beforeEach(async () => {
  await db.clear(); await db.pool.query("truncate fitx.coach_codes, fitx.coach_tries, fitx.recipes, fitx.erased");
  for (const [uid, name] of [["ann", "Ann"], ["ben", ""], ["coach", "Thandi"], ["other", "Sipho"], ["boss", "Boss"]]) await add(`users/${uid}`, { name });
  await add("admins/coach", { role: "coach" }); await add("admins/other", { role: "coach" }); await add("admins/boss", { role: "admin" });
});

it("gives each coach one code that keeps working until they change or close it", async () => {
  const first = await code(); expect(first).toMatch(/^[BCDFGHJKMNPQRTVWXYZ2346789]{6}$/); expect(await code()).toBe(first); expect(await code("other")).not.toBe(first);
  for (const who of ["ann", "boss", null]) await expect(ask(who, "coach_code")).rejects.toMatchObject(no);
  const next = (await ask("coach", "coach_code", { p_action: "new" })).code; expect(next).not.toBe(first); expect(await ask("ann", "coach_peek", { p_code: first })).toEqual({ state: "unknown" });
  await ask("coach", "coach_code", { p_action: "close" }); expect(await ask("ann", "coach_peek", { p_code: next })).toEqual({ state: "unknown" }); await ask("coach", "coach_code", { p_action: "open" }); expect((await ask("ann", "coach_peek", { p_code: next })).state).toBe("ready");
  await expect(ask("coach", "coach_codes")).rejects.toMatchObject(no); expect((await ask("boss", "coach_codes")).map((row: any) => row.coach).sort()).toEqual(["coach", "other"]);
});
it("connects a member who types the code, however they write it, and says who it is first", async () => {
  const own = await code(), typed = ` ${own.slice(0, 3).toLowerCase()}-${own.slice(3)} `;
  expect(await ask("ann", "coach_peek", { p_code: typed })).toEqual({ state: "ready", name: "Thandi" }); expect(await read("coachAssignments/coach_ann")).toBeUndefined();
  expect(await ask("ann", "coach_join", { p_code: typed, p_goal: " Run 5 km " })).toEqual({ state: "joined", name: "Thandi" });
  expect(await read("coachAssignments/coach_ann")).toMatchObject({ coachId: "coach", memberId: "ann", memberName: "Ann", coachName: "Thandi", goal: "Run 5 km", status: "active", assignedBy: "ann" });
  expect((await ask("ann", "coach_join", { p_code: own })).state).toBe("joined");
  await ask("ben", "coach_join", { p_code: own }); expect(await read("coachAssignments/coach_ben")).toMatchObject({ memberName: "Member", goal: "" });
  const trail = (await db.pool.query("select data from fitx.docs where parent = 'activityLogs'")).rows.map(row => row.data); expect(trail).toHaveLength(2); expect(trail[0]).toMatchObject({ action: "coach.join", meta: { uid: "coach" } });
});
it("turns away the team, suspended accounts, strangers and people whose coach has left the team", async () => {
  const own = await code(); expect((await ask("coach", "coach_join", { p_code: own })).state).toBe("self"); expect((await ask("other", "coach_join", { p_code: own })).state).toBe("team"); expect(await read("coachAssignments/coach_other")).toBeUndefined();
  await expect(ask(null, "coach_peek", { p_code: own })).rejects.toMatchObject(no); await expect(ask("nobody", "coach_join", { p_code: own })).rejects.toMatchObject(no);
  await add("users/ann", { name: "Ann", suspended: true }); await expect(ask("ann", "coach_join", { p_code: own })).rejects.toMatchObject(no);
  await add("admins/coach", { role: "readonly" }); expect((await ask("ben", "coach_join", { p_code: own })).state).toBe("unknown");
});
it("stops someone who keeps guessing, even once they guess right", async () => {
  const own = await code(); for (let i = 0; i < 10; i++) expect((await ask("ann", "coach_peek", { p_code: `WRONG${i}` })).state).toBe("unknown");
  expect((await ask("ann", "coach_join", { p_code: own })).state).toBe("wait"); expect((await ask("ben", "coach_peek", { p_code: own })).state).toBe("ready");
  await db.pool.query("update fitx.coach_tries set at = now() - interval '61 minutes'"); expect((await ask("ann", "coach_join", { p_code: own })).state).toBe("joined");
});
it("lets either side end it and start again, without losing the goal", async () => {
  const own = await code(); await ask("ann", "coach_join", { p_code: own, p_goal: "Squat 100" });
  for (const who of ["ben", "other", null]) await expect(ask(who, "coach_end", { p_assignment: "coach_ann" })).rejects.toMatchObject(no);
  await ask("ann", "coach_end", { p_assignment: "coach_ann" }); expect(await read("coachAssignments/coach_ann")).toMatchObject({ status: "archived", goal: "Squat 100" });
  await ask("ann", "coach_join", { p_code: own }); expect(await read("coachAssignments/coach_ann")).toMatchObject({ status: "active", goal: "Squat 100" });
  await ask("coach", "coach_goal", { p_assignment: "coach_ann", p_goal: "Squat 120" }); await expect(ask("ann", "coach_goal", { p_assignment: "coach_ann", p_goal: "Easy" })).rejects.toMatchObject(no); await expect(ask("other", "coach_goal", { p_assignment: "coach_ann", p_goal: "x" })).rejects.toMatchObject(no);
  await ask("coach", "coach_end", { p_assignment: "coach_ann" }); expect(await read("coachAssignments/coach_ann")).toMatchObject({ status: "archived", goal: "Squat 120" });
});
it("shows a coach's recipes to their own members, and to everyone only when asked", async () => {
  await ask("ann", "coach_join", { p_code: await code() }); await save("coach", { title: "For mine" }); await save("coach", { title: "For all" }, true); await save("coach", { title: "Not ready" }, true, false);
  expect(await titles("ann")).toEqual(["For all", "For mine"]); expect(await titles("ben")).toEqual(["For all"]); expect(await titles("coach", true)).toEqual(["For all", "For mine", "Not ready"]); expect(await titles("other", true)).toEqual([]); expect(await titles("boss", true)).toHaveLength(3);
  await expect(titles("ann", true)).rejects.toMatchObject(no); await expect(titles(null as never)).rejects.toMatchObject(no);
  const [mine] = (await ask("ann", "recipes")).filter((row: any) => row.data.title === "For mine"); expect(mine).toMatchObject({ by: "Thandi", yours: true, mine: false, coach: "coach" });
  await access({ recipes: { mode: "disabled" } }); expect(await titles("ann")).toEqual(["For all", "For mine"]); expect(await titles("ben")).toEqual([]); await access({ library: { mode: "disabled" } }); expect(await titles("ann")).toEqual(["For all"]); await access({});
  await ask("ann", "coach_end", { p_assignment: "coach_ann" }); expect(await titles("ann")).toEqual(["For all"]); await add("admins/coach", { role: "readonly" }); expect(await titles("ann")).toEqual([]);
});
it("only lets authors write recipes, only their own, and only sensible ones", async () => {
  await expect(save("ann")).rejects.toMatchObject(no); const id = await save("coach"); await expect(save("other", {}, false, true, id)).rejects.toMatchObject(no); await save("boss", { title: "Tidied" }, false, true, id);
  expect((await ask("coach", "recipes", { p_mine: true }))[0]).toMatchObject({ mine: true, data: { title: "Tidied" } });
  for (const more of [{ title: "" }, { type: "poison" }, { minutes: 0 }, { ingredients: [] }, { ingredients: [{ t: "x", n: "x", g: -1, q: 1, u: "g" }] }, { ingredients: [{ t: "x", n: "x", g: 1, q: 1, u: "bucket" }] }, { ingredients: [{ t: "x", n: "x", g: 1 }] }, { steps: [""] }, { per: [1, 2, 3] }, { per: [1, 2, 3, 4, "5"] }, { contains: ["love"] }, { diets: ["keto"] }, { extra: 1 }, { photo: "https://evil.test/a.jpg" }]) await expect(save("coach", more)).rejects.toMatchObject(bad);
  await ask("other", "recipe_remove", { p_id: id }); expect(await titles("coach", true)).toEqual(["Tidied"]); await ask("coach", "recipe_remove", { p_id: id }); expect(await titles("coach", true)).toEqual([]);
});
it("takes a coach's code and recipes away with their account, and keeps the tables closed", async () => {
  await save("coach", {}, true); const own = await code(); await ask("coach", "erase_member", { p_uid: "coach" }); expect(await titles("ann")).toEqual([]); expect((await ask("ann", "coach_peek", { p_code: own })).state).toBe("unknown");
  for (const table of ["coach_codes", "coach_tries", "recipes"]) await expect(db.pool.query(`set role anon; select * from fitx.${table}`)).rejects.toThrow(/permission denied/); await db.pool.query("reset role");
});
it("lets coaches change only the library plans they wrote", async () => {
  await add("library_workouts/p1", { title: "Thandi's plan", status: "published", createdBy: "coach" }); const other = await db.client("other"), own = await db.client("coach"), boss = await db.client("boss");
  const { doc, updateDoc, deleteDoc } = await import("@/lib/data/api");
  await expect(updateDoc(doc(other as never, "library_workouts", "p1"), { title: "Mine now" })).rejects.toMatchObject(no); await expect(deleteDoc(doc(other as never, "library_workouts", "p1"))).rejects.toMatchObject(no);
  await updateDoc(doc(own as never, "library_workouts", "p1"), { title: "Better plan" }); expect((await read("library_workouts/p1")).title).toBe("Better plan"); await deleteDoc(doc(boss as never, "library_workouts", "p1")); expect(await read("library_workouts/p1")).toBeUndefined();
});
it("lets anyone with a coach see and answer what that coach shares, on every plan", async () => {
  await access({ library: { mode: "premium", requiredPlan: "pro" }, recipes: { mode: "premium", requiredPlan: "plus" } }); await add("memberAccess/ann", { plan: "free", features: [], expiresAt: null, trialStartedAt: null });
  await ask("ann", "coach_join", { p_code: await code() }); await save("coach", { title: "For mine" }); await add("coachAssignments/coach_ann/programmes/w1", { title: "Home strength", kind: "workout", status: "published" });
  expect(await titles("ann")).toEqual(["For mine"]); expect(await titles("ben")).toEqual([]);
  const { doc, getDoc, serverTimestamp, setDoc } = await import("@/lib/data/api"), ann = await db.client("ann"), answer = () => setDoc(doc(ann as never, "coachAssignments", "coach_ann", "responses", "w1"), { memberId: "ann", status: "completed", feedback: "Done", updatedAt: serverTimestamp() });
  await answer(); expect(await read("coachAssignments/coach_ann/responses/w1")).toMatchObject({ status: "completed" }); await add("library_workouts/p1", { title: "Library plan", status: "published" }); await expect(getDoc(doc(ann as never, "library_workouts", "p1"))).rejects.toMatchObject(no);
  await access({ library: { mode: "disabled" } }); await expect(answer()).rejects.toMatchObject(no); await access({ library: { mode: "premium", requiredPlan: "pro" } }); await ask("ann", "coach_end", { p_assignment: "coach_ann" }); await expect(answer()).rejects.toMatchObject(no); expect(await titles("ann")).toEqual([]);
});
it("opens a coach's groups to their own members on every plan, and to nobody else", async () => {
  await access({ community: { mode: "premium", requiredPlan: "pro" } }); for (const uid of ["ann", "ben"]) await add(`memberAccess/${uid}`, { plan: "free", features: [], expiresAt: null, trialStartedAt: null });
  await ask("ann", "coach_join", { p_code: await code() }); await ask("ben", "coach_join", { p_code: await code("other") });
  await add("communityGroups/g", { name: "Strength club", coachId: "coach", status: "active" }); await add("communityGroups/g/members/ann", { uid: "ann", role: "member", status: "active", assignmentId: "coach_ann" }); await add("communityGroups/g/members/ben", { uid: "ben", role: "member", status: "active", assignmentId: "other_ben" });
  const { doc, getDoc } = await import("@/lib/data/api"), open = async (uid: string) => getDoc(doc(await db.client(uid) as never, "communityGroups", "g"));
  expect((await open("ann")).exists()).toBe(true); await expect(open("ben")).rejects.toMatchObject(no);
  await access({ community: { mode: "disabled" } }); await expect(open("ann")).rejects.toMatchObject(no); await access({ community: { mode: "premium", requiredPlan: "pro" } });
  await ask("ann", "coach_end", { p_assignment: "coach_ann" }); await expect(open("ann")).rejects.toMatchObject(no);
});
it("keeps photos and measurements someone already has when their plan has no room for more", async () => {
  const change = (op: string, id: string, who = "ann", kind = "progressPhotos") => ask(who, "commit", { commit_id: randomUUID(), writes: [{ op, path: `users/${who}/${kind}/${id}`, ...(op === "delete" ? {} : { data: { pose: "Front" } }) }] });
  await change("set", "one"); await access({ body: { mode: "premium", requiredPlan: "plus" }, community: { mode: "free" } });
  for (const kind of ["progressPhotos", "measurements"]) await expect(change("set", "two", "ann", kind)).rejects.toMatchObject(no); await change("set", "w", "ann", "weightLogs");
  expect((await ask("ann", "query", { parent: "users/ann/progressPhotos" })).docs).toHaveLength(1); await change("delete", "one"); expect(await read("users/ann/progressPhotos/one")).toBeUndefined();
  await add("memberAccess/ben", { plan: "plus", features: [], expiresAt: null }); await change("set", "mine", "ben"); await add("memberAccess/ann", { plan: "free", features: ["body"], expiresAt: null }); await change("set", "two");
});
