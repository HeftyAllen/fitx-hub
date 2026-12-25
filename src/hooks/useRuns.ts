import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useOffline } from "@/contexts/OfflineContext";
import { collection, doc, onSnapshot, orderBy, query } from "@/lib/data/firestore";
import { db } from "@/lib/firebase";
import { queuedRun, readRun, readRunSettings, RUN_DEFAULTS, saveRunSettings, type RunSettings } from "@/lib/run/store";
import type { RunSummary } from "@/lib/run/stats";

/** Every run, newest first, with the ones still waiting on this device already among them. */
export function useRuns(on = true) {
  const { user } = useAuth(), { queue } = useOffline(), uid = user?.uid, [saved, setSaved] = useState<RunSummary[]>([]), [state, setState] = useState<"loading" | "ready" | "failed">("loading"), [again, setAgain] = useState(0);
  useEffect(() => {
    if (!uid || !on) return; setState("loading");
    return onSnapshot(query(collection(db, "users", uid, "runs"), orderBy("date", "desc")), { includeMetadataChanges: true }, snap => { setSaved(snap.docs.flatMap(item => readRun(item.id, item.data()) ?? [])); setState("ready"); }, () => setState("failed"));
  }, [uid, again, on]);
  const waiting = useMemo(() => queue.flatMap(entry => queuedRun(entry) ?? []), [queue]);
  const runs = useMemo(() => { const newer = new Set(waiting.map(run => run.id)); return [...waiting, ...saved.filter(run => !newer.has(run.id))].sort((a, b) => b.at - a.at); }, [saved, waiting]);
  return { runs, state, waiting: useMemo(() => new Set(waiting.map(run => run.id)), [waiting]), retry: useCallback(() => setAgain(value => value + 1), []) };
}
export function useRunSettings() {
  const { user } = useAuth(), uid = user?.uid, [settings, setSettings] = useState<RunSettings>(RUN_DEFAULTS);
  useEffect(() => { if (!uid) return; return onSnapshot(doc(db, "users", uid, "runSettings", "main"), snap => setSettings(readRunSettings(snap.data())), () => {}); }, [uid]);
  const save = useCallback(async (change: Partial<RunSettings>) => { if (!uid) return; setSettings(old => ({ ...old, ...change })); await saveRunSettings(uid, change); }, [uid]);
  return { settings, save };
}
