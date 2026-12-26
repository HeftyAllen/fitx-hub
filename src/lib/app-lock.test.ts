// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { dropLock, lockWord, readLock, seen, setWait, shouldLock } from "./app-lock";

const NOW = 1_800_000_000_000;
describe("opening with a fingerprint or face", () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem("fitx-lock:ann", JSON.stringify({ id: "abc", after: 60_000 })); });
  it("asks on a fresh start, and only the person who turned it on", () => { expect(shouldLock("ann", NOW)).toBe(true); expect(shouldLock("ben", NOW)).toBe(false); });
  it("stays open for the time they chose", () => { seen("ann", NOW); expect(shouldLock("ann", NOW + 59_000)).toBe(false); expect(shouldLock("ann", NOW + 61_000)).toBe(true); setWait("ann", 900_000); expect(shouldLock("ann", NOW + 61_000)).toBe(false); setWait("ann", 0); expect(shouldLock("ann", NOW + 1)).toBe(true); });
  it("isn't fooled by a clock that was set back", () => { seen("ann", NOW); expect(shouldLock("ann", NOW - 3600e3)).toBe(true); });
  it("goes away with the sign-out, and ignores a damaged setting", () => { dropLock("ann"); expect(readLock("ann")).toBeNull(); localStorage.setItem("fitx-lock:ann", "{oops"); expect(shouldLock("ann", NOW)).toBe(false); });
  it("uses the name people know from their device", () => { expect(lockWord("Mozilla/5.0 (iPhone; CPU)")).toMatch(/Face ID/); expect(lockWord("Mozilla/5.0 (Linux; Android 15)")).toBe("fingerprint or face"); expect(lockWord("Mozilla/5.0 (Windows NT 10.0)")).toBe("Windows Hello"); });
});
