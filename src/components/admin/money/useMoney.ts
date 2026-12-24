import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { collection, usingPostgres } from "@/lib/data/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useAdmin } from "@/hooks/useAdmin";
import { useRows } from "@/hooks/useRows";
import { localDay } from "@/lib/coach-day";
import { membershipInterestPlan, normalizeMemberAccess, type MemberAccess } from "@/lib/feature-access";
import { money, standing, type Cover, type PaidPlan } from "@/lib/money";

export interface Payer { uid: string; name: string; email: string; access: MemberAccess; wants: PaidPlan | null; cover?: Cover; at: ReturnType<typeof standing> }
/** Members with their plan, and the money book's totals. Only an administrator's page may use it. */
export function useMoney() {
  const { user } = useAuth(), { canManageSystem } = useAdmin(), client = useQueryClient();
  const summary = useQuery({ queryKey: ["money", user?.uid, "summary"], queryFn: () => money.summary(localDay()), enabled: canManageSystem && usingPostgres, refetchInterval: 120_000 });
  const users = useRows("money-users", () => canManageSystem ? collection(db, "users") : null), access = useRows("money-access", () => canManageSystem ? collection(db, "memberAccess") : null), team = useRows("money-team", () => canManageSystem ? collection(db, "admins") : null);
  const members = useMemo<Payer[]>(() => {
    const plans = new Map(access.rows.map(row => [row.id, normalizeMemberAccess(row)])), staff = new Set(team.rows.map(row => row.id)), covers = new Map(summary.data?.paying.map(cover => [cover.uid, cover]));
    return users.rows.filter(row => !row.deleted && !staff.has(row.id)).map(row => { const own = plans.get(row.id) ?? normalizeMemberAccess({}), cover = covers.get(row.id); return { uid: row.id, name: String(row.name || row.email || "Member"), email: String(row.email || ""), access: own, wants: membershipInterestPlan(row.membershipInterest), cover, at: standing(own, !!cover) }; }).sort((a, b) => a.name.localeCompare(b.name));
  }, [users.rows, access.rows, team.rows, summary.data]);
  return { summary, members, loading: users.loading || access.loading || team.loading, error: users.error || access.error || team.error, refresh: () => client.invalidateQueries({ queryKey: ["money"] }) };
}
export type Money = ReturnType<typeof useMoney>;
