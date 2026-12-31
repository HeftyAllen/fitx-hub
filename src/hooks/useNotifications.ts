import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { useBrand } from "@/contexts/SiteSettingsContext";
import { useUnits } from "@/hooks/useUnits";
import { doc, onSnapshot, setDoc, usingPostgres } from "@/lib/data/firestore";
import { trialName } from "@/lib/feature-access";
import { db } from "@/lib/firebase";
import { fetchNotices, inbox, keepIds, NO_STATE, noticeOf, readState, welcomeNotice, type Choices, type InboxState, type Notice } from "@/lib/notices";

/** Everything under the bell. The list comes from the database, and what was read or cleared follows the account to every device. */
export function useNotifications() {
  const { user, userProfile } = useAuth(), { config } = useFeatureAccess(), brand = useBrand(), units = useUnits(), uid = user?.uid, joined = Date.parse(user?.metadata?.creationTime ?? "") || 0;
  const [state, setState] = useState<InboxState | null>(null);
  const { data, error, isLoading, refetch } = useQuery({ queryKey: ["notices", uid], queryFn: fetchNotices, enabled: !!uid && usingPostgres, staleTime: 60_000, refetchInterval: 5 * 60_000, refetchOnWindowFocus: true, retry: 1 });
  useEffect(() => { if (!uid) return; setState(null); return onSnapshot(doc(db, "users", uid, "inbox", "state"), snap => setState(readState(snap.data())), () => setState(NO_STATE)); }, [uid]);
  const plan = trialName(config), choices = userProfile?.notifications as Choices | undefined;
  const all = useMemo<Notice[]>(() => [...(data ?? []).flatMap(raw => noticeOf(raw, { units, plan }) ?? []), ...(joined && Date.now() - joined < 7 * 864e5 ? [welcomeNotice(joined, brand.name)] : [])], [data, units, plan, joined, brand.name]);
  const items = useMemo(() => state ? inbox(all, state, choices, joined) : [], [all, state, choices, joined]);
  const save = useCallback((next: InboxState) => {
    setState(next); if (uid) void setDoc(doc(db, "users", uid, "inbox", "state"), { read: keepIds(next.read, all), gone: keepIds(next.gone, all), readBefore: next.readBefore, goneBefore: next.goneBefore }).catch(() => {});
  }, [uid, all]);
  const now = state ?? NO_STATE;
  return {
    items, unread: items.filter(item => !item.read).length, loading: isLoading || !state, failed: !!error && !data, refresh: () => void refetch(),
    read: (id: string) => { if (!now.read.includes(id)) save({ ...now, read: [...now.read, id] }); },
    readAll: () => save({ ...now, readBefore: Date.now() }),
    /** Both answer with what puts it back. */
    clear: (id: string) => { save({ ...now, gone: [...now.gone, id] }); return () => save(now); },
    clearAll: () => { save({ ...now, goneBefore: Date.now(), gone: [] }); return () => save(now); },
  };
}
export type Inbox = ReturnType<typeof useNotifications>;
