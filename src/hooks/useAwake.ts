import { useEffect } from "react";

/** Keeps the phone from going dark. Browsers without this simply carry on. */
export function useAwake(on: boolean) {
  useEffect(() => {
    if (!on || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | undefined, over = false;
    const hold = () => { if (document.visibilityState === "visible") navigator.wakeLock.request("screen").then(held => { if (over) void held.release(); else lock = held; }, () => {}); };
    hold(); document.addEventListener("visibilitychange", hold);
    return () => { over = true; document.removeEventListener("visibilitychange", hold); void lock?.release(); };
  }, [on]);
}
