import { logActivity } from "@/lib/activity";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { findNewRecords, type SavedRecord } from "@/lib/new-records";
import {
  collection,
  doc,
  getDocs,
  setDoc,
  Timestamp,
  disableNetwork,
  enableNetwork,
} from "@/lib/data/firestore";
import { db, auth } from "@/lib/firebase";
import { writeRun } from "@/lib/run/store";
import { useAuth } from "@/contexts/AuthContext";
import { useOnline } from "@/hooks/useOnline";
import {
  listWorkouts,
  subscribeQueue,
  syncWorkouts,
  type QueuedWorkout,
} from "@/lib/offline/queue";
interface State {
  online: boolean;
  queue: QueuedWorkout[];
  syncing: boolean;
  storageError: boolean;
  retry: () => void;
}
const OfflineContext = createContext<State | null>(null);

/** Best effort: the workout itself is already saved, and plans without Personal records simply refuse this. */
async function saveNewRecords(entry: QueuedWorkout) {
  try {
    const records = collection(db, "users", entry.uid, "personalRecords");
    const saved = (await getDocs(records)).docs.filter((item) => !item.id.startsWith(entry.id)).map((item) => item.data() as SavedRecord);
    const found = findNewRecords(entry.id, entry.payload.exercises, saved);
    await Promise.all(found.map(({ id, ...record }) => setDoc(doc(records, id), { ...record, date: Timestamp.fromMillis(entry.payload.dateMs) })));
    if (found.length) toast.success(found.length === 1 ? `New personal record: ${found[0].exerciseName}, ${found[0].value} kg` : `${found.length} new personal records from this workout`);
  } catch { /* Not on this plan, or offline again. */ }
}
export function OfflineProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const online = useOnline();
  const [owner, setOwner] = useState<string>();
  const [queue, setQueue] = useState<QueuedWorkout[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const networkWasDisabled = useRef(false);
  useEffect(() => {
    // Explicitly reconnect the SDK after an offline launch rather than waiting
    // for its failed-network backoff to expire.
    if (!online) {
      networkWasDisabled.current = true;
      void disableNetwork(db).catch(() => {});
    } else if (networkWasDisabled.current) {
      networkWasDisabled.current = false;
      void enableNetwork(db).catch(() => {});
    }
  }, [online]);
  const again = useRef(() => {});
  const sync = useCallback(
    async (retryFailed = false) => {
      if (!user || !navigator.onLine) return;
      setSyncing(true);
      try {
        await syncWorkouts(
          user.uid,
          async (entry) => {
            if (auth.currentUser?.uid !== entry.uid)
              throw new Error(
                "Sign in to the account that saved this workout.",
              );
            const { dateMs, run, ...payload } = entry.payload, date = Timestamp.fromMillis(dateMs), log = doc(db, "users", entry.uid, "workoutLogs", entry.id);
            if (run) {
              await writeRun(entry.uid, entry.id, { ...payload, date }, run, date);
              void logActivity("run.complete");
              return;
            }
            await setDoc(log, { ...payload, date });
            void logActivity("workout.complete");
            await saveNewRecords(entry);
          },
          retryFailed,
        );
        // Something added or changed while the others were on their way goes straight after them.
        if (navigator.onLine && (await listWorkouts(user.uid)).some((entry) => !entry.error)) again.current();
      } catch {
        setStorageError(true);
      } finally {
        setSyncing(false);
      }
    },
    [user],
  );
  again.current = () => { setTimeout(() => void sync(), 50); };
  useEffect(() => {
    let alive = true;
    setQueue([]);
    setOwner(user?.uid);
    setSyncing(false);
    setStorageError(false);
    const refresh = async () => {
      if (!user) return;
      try {
        const entries = await listWorkouts(user.uid);
        if (alive) {
          setQueue(entries);
          setStorageError(false);
        }
      } catch {
        if (alive) setStorageError(true);
      }
    };
    void refresh();
    const stop = subscribeQueue(() => {
      void refresh();
    });
    // Pick up changes from other open tabs without moving private data into messages.
    const timer = window.setInterval(() => {
      void refresh();
    }, 5000);
    return () => {
      alive = false;
      stop();
      clearInterval(timer);
    };
  }, [user]);
  const pendingIds = queue
    .filter((r) => !r.error)
    .map((r) => `${r.id}@${r.savedAt}`)
    .join(",");
  useEffect(() => {
    if (online && pendingIds) void sync();
  }, [online, pendingIds, sync]);
  const value = {
    online,
    queue: owner === user?.uid ? queue : [],
    syncing,
    storageError,
    retry: () => {
      void sync(true);
    },
  };
  return (
    <OfflineContext.Provider value={value}>{children}</OfflineContext.Provider>
  );
}
export function useOffline() {
  const value = useContext(OfflineContext);
  if (!value) throw new Error("OfflineProvider is missing");
  return value;
}
