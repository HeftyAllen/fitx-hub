import { createDatabase } from "./harness";
export * from "@/lib/data/api";
export { Timestamp } from "firebase/firestore";
export type RulesTestEnvironment = Awaited<ReturnType<typeof initializeTestEnvironment>>;
// One test publishes Firebase rules that refuse profile reads, then puts the real ones back. This does the same.
const REAL = "fitx.can_read_real(text[], jsonb, boolean)", USED = "fitx.can_read(text[], jsonb, boolean)";
export async function initializeTestEnvironment(options?: { firestore?: { rules?: string } }) {
  const database = await createDatabase("fitx_e2e", false), rules = options?.firestore?.rules;
  if (rules) {
    const refusing = (await database.pool.query("select to_regprocedure($1) is not null as yes", [REAL])).rows[0].yes;
    if (refusing) await database.pool.query(`drop function ${USED}; alter function ${REAL} rename to can_read`);
    if (rules.includes("allow read: if false;")) await database.pool.query(`alter function ${USED} rename to can_read_real;
      create function fitx.can_read(p text[], d jsonb, listing boolean) returns boolean language sql stable as $$ select case when p[3] = 'profile' then false else fitx.can_read_real(p, d, listing) end $$`);
  }
  return { clearFirestore: database.clear, cleanup: database.close,
    authenticatedContext: (uid: string) => ({ firestore: () => database.clientNow(uid, "https://securetoken.google.com/demo-fitx-workspaces") }),
    withSecurityRulesDisabled: async (work: (context: { firestore: () => ReturnType<typeof database.trusted> }) => Promise<unknown>) => { const db = database.trusted(); await db.setUser("trusted"); await work({ firestore: () => db }); } };
}
