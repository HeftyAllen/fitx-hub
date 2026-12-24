import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Ban, CheckCircle2 } from "lucide-react";
import { collection, onSnapshot, query, where, usingPostgres } from "@/lib/data/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useCommunityGroups } from "@/hooks/useCommunity";
import { useRows } from "@/hooks/useRows";
import { FeedReports } from "@/components/community/CommunityFeed";
import { ReportCard } from "@/components/community/CommunityModeration";
import AdminHeader from "@/components/admin/AdminHeader";
import type { CommunityReport } from "@/lib/community";
import { activeThisWeek, joinedThisWeek } from "@/lib/member-counts";
import { countOf } from "@/lib/units";

/** Everything a moderator has to decide on, in one place and answerable without leaving it. */
export default function ModeratorHome() {
  const { user } = useAuth(), { groups, loading, error } = useCommunityGroups(user?.uid, "moderator", true);
  const [reports, setReports] = useState<Record<string, CommunityReport[]>>({}), [broken, setBroken] = useState(false);
  const key = groups.map(group => group.id).sort().join();
  useEffect(() => {
    setReports({}); setBroken(false);
    const stops = key.split(",").filter(Boolean).map(id => onSnapshot(query(collection(db, "communityGroups", id, "reports"), where("status", "==", "open")), snap => setReports(old => ({ ...old, [id]: snap.docs.map(item => ({ ...item.data(), id: item.id }) as CommunityReport) })), () => setBroken(true)));
    return () => stops.forEach(stop => stop());
  }, [key]);
  const members = useRows("members", () => collection(db, "users")), tickets = useRows("open-tickets", () => query(collection(db, "supportTickets"), where("status", "==", "open")));
  const people = useMemo(() => members.rows.filter(row => !row.deleted), [members.rows]), suspended = people.filter(row => row.suspended);
  const waiting = groups.flatMap(group => (reports[group.id] ?? []).map(report => ({ group, report })));
  const facts: [string, number, string][] = [["Tickets to answer", tickets.rows.length, "/admin/support"], ["Joined this week", people.filter(row => joinedThisWeek(row)).length, "/admin/users?show=new"], ["Active this week", people.filter(row => activeThisWeek(row)).length, "/admin/users?show=active"]];
  return <div className="space-y-6">
    <AdminHeader title="Review queue">Posts and messages that members have reported. Hiding one removes it for everyone; keeping it closes the report.</AdminHeader>
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="space-y-5">
        {usingPostgres && <FeedReports />}
        <section aria-label="Reported group messages" className="workspace-card p-5"><h2 className="text-lg font-bold">Reported group messages {waiting.length > 0 && <span className="workspace-accent">{waiting.length}</span>}</h2>
          {error || broken ? <p role="alert" className="mt-2 text-sm text-destructive">Some group reports could not load. Check your connection.</p> : loading ? <p role="status" className="mt-2 text-sm text-muted-foreground">Loading reports…</p>
            : !waiting.length ? <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground"><CheckCircle2 size={17} className="workspace-accent" />{groups.length ? `Nothing reported in ${countOf(groups.length, "coach group")}.` : "There are no coach groups yet."}</p>
            : <div className="mt-4 space-y-4">{waiting.map(({ group, report }) => <div key={report.id}><p className="mb-1.5 text-xs font-semibold text-muted-foreground">{group.name}</p><ReportCard group={group} report={report} /></div>)}</div>}</section>
      </div>
      <aside className="space-y-5">
        <section aria-label="Your community" className="workspace-card divide-y divide-border">{facts.map(([label, value, to]) => <Link key={label} to={to} className="flex items-center justify-between gap-3 p-4 hover:bg-secondary/50"><span className="text-sm">{label}</span><span className="flex items-center gap-2 text-lg font-bold tabular-nums">{members.error || tickets.error ? "?" : members.loading || tickets.loading ? "…" : value}<ArrowRight size={15} className="text-muted-foreground" /></span></Link>)}</section>
        <section aria-label="Suspended members" className="workspace-card p-5"><h2 className="flex items-center gap-2 text-sm font-bold"><Ban size={15} />Suspended now</h2>
          {!suspended.length ? <p className="mt-2 text-sm text-muted-foreground">Nobody is suspended.</p> : <><ul className="mt-3 space-y-2">{suspended.slice(0, 6).map(row => <li key={row.id} className="truncate text-sm">{row.name || row.email || "Member"}</li>)}</ul><Link to="/admin/users?show=suspended" className="mt-3 inline-block text-sm font-semibold workspace-accent">Review suspensions</Link></>}</section>
      </aside>
    </div>
  </div>;
}
