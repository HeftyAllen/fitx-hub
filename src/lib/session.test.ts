import { describe, expect, it, vi } from "vitest";
import type { Auth, User } from "firebase/auth";
import { keepSession } from "./session";

const person = (code?: string) => ({ uid: "one", reload: async () => { if (code) throw Object.assign(new Error(code), { code }); } }) as unknown as User;
async function restore(code?: string) {
  const directlySetCurrentUser = vi.fn(async () => {});
  const auth = { reloadAndSetCurrentUserOrClear: async () => { throw new Error("not replaced"); }, directlySetCurrentUser };
  keepSession(auth as unknown as Auth);
  await (auth.reloadAndSetCurrentUserOrClear as unknown as (user: User) => Promise<void>)(person(code));
  return (directlySetCurrentUser.mock.calls as unknown[][])[0][0];
}

describe("keeping people signed in", () => {
  it("keeps the sign-in when the check could not be made", async () => {
    for (const code of [undefined, "auth/network-request-failed", "auth/internal-error", "auth/too-many-requests", "auth/quota-exceeded", "auth/timeout"]) expect(await restore(code)).toMatchObject({ uid: "one" });
  });
  it("ends it when the account says so", async () => {
    for (const code of ["auth/user-token-expired", "auth/user-disabled", "auth/user-not-found"]) expect(await restore(code)).toBeNull();
  });
});
