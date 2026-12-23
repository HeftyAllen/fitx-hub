/** Lets tests/firestore.rules.test.mjs run unchanged against PostgreSQL instead of the Firebase emulator. */
import { afterAll, beforeAll, beforeEach as each, test as vitest } from "vitest";
import { DataError } from "@/lib/data/values";
import { createDatabase } from "./harness";
export * from "@/lib/data/api";
export { Timestamp } from "firebase/firestore";

export const before = beforeAll, after = afterAll, beforeEach = each;
// Photo and logo files stay on Firebase Storage, so those checks still belong to the emulator run.
const STORAGE = /^(private member uploads|branding uploads)/;
export const test = (name: string, work: () => Promise<void>) => (STORAGE.test(name) ? vitest.skip : vitest)(name, work, 30_000);

export async function initializeTestEnvironment() {
  const database = await createDatabase("fitx_rules_test");
  return {
    clearFirestore: database.clear, clearStorage: async () => {}, cleanup: database.close,
    authenticatedContext: (uid: string) => ({ firestore: () => database.clientNow(uid) }),
    unauthenticatedContext: () => ({ firestore: () => database.clientNow(null) }),
    withSecurityRulesDisabled: (work: (context: { firestore: () => unknown }) => Promise<unknown>) => { const db = database.trusted(); return work({ firestore: () => db }); },
  };
}
export const assertSucceeds = <T,>(work: Promise<T>) => work;
export async function assertFails(work: Promise<unknown>) {
  try { await work; } catch (error) {
    if (error instanceof DataError && error.code === "permission-denied") return error;
    throw new Error(`Expected permission-denied, got ${error}`);
  }
  throw new Error("Expected permission-denied, but it was allowed");
}
const unused = () => { throw new Error("Storage is not part of this run"); };
export { unused as getBytes, unused as ref, unused as uploadBytes, unused as deleteObject };
