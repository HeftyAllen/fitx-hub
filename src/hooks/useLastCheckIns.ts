import { useEffect, useState } from "react";
import { collection, limit, onSnapshot, orderBy, query } from "@/lib/data/firestore";
import { db } from "@/lib/firebase";
import type { CheckIn } from "@/lib/coach-day";

/** The newest check-in of each member, or nothing until it is known. Null means there isn't one. */
export function useLastCheckIns(ids: string[]) {
  const [last, setLast] = useState<Record<string, CheckIn | null>>({}), key = [...ids].sort().join();
  useEffect(() => {
    setLast({});
    const stops = key.split(",").filter(Boolean).map(id => onSnapshot(query(collection(db, "coachAssignments", id, "checkIns"), orderBy("createdAt", "desc"), limit(1)), snap => setLast(old => ({ ...old, [id]: snap.docs[0]?.data() ?? null })), () => {}));
    return () => stops.forEach(stop => stop());
  }, [key]);
  return last;
}
