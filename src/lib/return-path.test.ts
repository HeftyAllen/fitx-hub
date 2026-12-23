import { describe, expect, it } from "vitest";
import { safeReturnPath, signInPath } from "./return-path";

describe("return path", () => {
  it("keeps pages inside the app, with their query", () => {
    expect(safeReturnPath("/settings?section=prefs")).toBe("/settings?section=prefs");
    expect(signInPath("/settings?section=prefs")).toBe("/auth?next=%2Fsettings%3Fsection%3Dprefs");
  });

  it("rejects other sites and sign-in loops", () => {
    for (const value of ["https://evil.test", "//evil.test", "/\\evil.test", "javascript:alert(1)", "/auth?next=/auth", "/", "", null]) {
      expect(safeReturnPath(value)).toBeNull();
    }
    expect(signInPath("/auth")).toBe("/auth");
  });
});
