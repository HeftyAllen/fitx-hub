import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Bug, Building2, CalendarClock, CheckCircle2, Flag, LifeBuoy, UserRound, Wallet, type LucideIcon } from "lucide-react";
import { collection, limit, orderBy, query, usingPostgres, where } from "@/lib/data/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useSiteSettings } from "@/contexts/SiteSettingsContext";
import { useRows } from "@/hooks/useRows";
import { useMoney } from "@/components/admin/money/useMoney";
import AdminHeader from "@/components/admin/AdminHeader";
import { Button } from "@/components/ui/button";
import { memberGreetingName } from "@/lib/member-identity";
import { activeThisWeek, joinedThisWeek, setupUnfinished } from "@/lib/member-counts";
import { ROLE_META, type AdminRole } from "@/lib/permissions";
import { timestampMillis } from "@/lib/community";
import { monthName, rand, shortDay } from "@/lib/money";
import { social } from "@/lib/social";
import { countOf } from "@/lib/units";

/** The owner's morning look: money, people, and the things only they can sort out. */
export default function AdminHome() {
  const { user, userProfile } = useAuth(), brand = useSiteSettings(), name = memberGreetingName(userProfile, user?.displayName), money = useMoney();
  const users = useRows("home-users", () => collection(db, "users")), team = useRows("home-team", () => collection(db, "admins")), tickets = useRows("home-tickets", () => query(collection(db, "supportTickets"), where("status", "==", "open"))), events = useRows("home-events", () => query(collection(db, "activityLogs"), orderBy("createdAt", "desc"), limit(200)));
  const reports = useQuery({ queryKey: ["social", user?.uid, "reports"], queryFn: social.reports, enabled: usingPostgres });
  const people = users.rows.filter(row => !row.deleted), staff = new Map(team.rows.map(row => [row.id, row.role as AdminRole])), members = people.filter(row => !staff.has(row.id)), day = Date.now() - 864e5;
  const faults = events.rows.filter(row => row.action === "app.error" && timestampMillis(row.createdAt) > day).length, ending = money.members.filter(item => item.at.standing === "paid" && item.at.ends && item.at.ends < Date.now() + 7 * 864e5).length;
  const jobs = ([
    [tickets.rows.length, LifeBuoy, `${countOf(tickets.rows.length, "member")} waiting for a reply`, "Support inbox", "/admin/support"],
    [reports.data?.length ?? 0, Flag, `${countOf(reports.data?.length ?? 0, "reported post")} to review`, "Community", "/admin/community"],
    [ending, CalendarClock, `${countOf(ending, "paid plan")} ending this week`, "See who", "/admin/money?tab=members"],
    [faults, Bug, `${countOf(faults, "fault")} in the last day`, "Activity trail", "/admin/activity"],
    [!brand.legalName || !brand.supportEmail ? 1 : 0, Building2, "Your privacy policy doesn't say who runs the app", "Add your details", "/admin/brand?part=identity"],
  ] as [number, LucideIcon, string, string, string][]).filter(([count]) => count > 0);
  const totals = money.summary.data?.months, month = totals?.at(-1), kept = month ? month.in - month.back : 0;
  const facts: [string, number, string][] = [["Members", members.length, "/admin/users"], ["Joined this week", members.filter(row => joinedThisWeek(row)).length, "/admin/users?show=new"], ["Active this week", members.filter(row => activeThisWeek(row)).length, "/admin/users?show=active"], ["Never finished signing up", members.filter(row => setupUnfinished(row)).length, "/admin/users?show=setup"]];
  const newest = members.filter(row => timestampMillis(row.createdAt)).sort((a, b) => timestampMillis(b.createdAt) - timestampMillis(a.createdAt)).slice(0, 6), crew = people.filter(row => staff.has(row.id)), waiting = users.loading || team.loading;
  return <div className="space-y-6">
    <AdminHeader title={`Welcome back${name ? `, ${name}` : ""}`}>{new Date().toLocaleDateString("en-ZA", { weekday: "long", day: "numeric", month: "long" })}</AdminHeader>
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.1fr_1fr]">
      <section aria-label="Needs you" className="workspace-card p-5 md:p-6"><h2 className="text-lg font-bold">Needs you</h2>
        {tickets.error || events.error || reports.error ? <p role="alert" className="mt-3 text-sm text-destructive">Some of this could not load. Check your connection.</p> : null}
        {tickets.loading || events.loading ? <p role="status" className="mt-3 text-sm text-muted-foreground">Looking for anything waiting…</p> : !jobs.length ? <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground"><CheckCircle2 size={18} className="workspace-accent" />Nothing is waiting for you.</p>
          : <ul className="mt-3 divide-y divide-border">{jobs.map(([, Icon, text, action, to]) => <li key={text}><Link to={to} className="flex items-center gap-3 py-3.5 hover:opacity-80"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 workspace-accent"><Icon size={18} /></span><span className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-3"><span className="block flex-1 text-sm font-semibold">{text}</span><span className="mt-1 flex shrink-0 items-center gap-1 text-xs font-semibold text-muted-foreground sm:mt-0">{action}<ArrowRight size={14} /></span></span></Link></li>)}</ul>}</section>
      <section aria-label="Money this month" className="workspace-hero workspace-card flex flex-col justify-between gap-6 p-5 md:p-6"><div><h2 className="flex items-center gap-2 text-lg font-bold"><Wallet size={18} className="workspace-accent" />{monthName(month?.month ?? new Date().toISOString().slice(0, 7), "long")}</h2>
        {!usingPostgres ? <p className="mt-3 text-sm text-muted-foreground">The money book opens once your data has moved.</p> : money.summary.error ? <p role="alert" className="mt-3 text-sm text-destructive">Your money could not load.</p> : <><p className="mt-3 text-5xl font-black tracking-tight tabular-nums">{month ? rand(kept) : "…"}</p><p className="mt-2 text-sm text-muted-foreground">{!month ? "Loading your money…" : kept || month.out ? `Received this month. ${rand(month.out)} spent, ${rand(kept - month.out)} left over.` : "Nothing received yet this month."}</p></>}</div>
        <div className="relative z-10 flex flex-wrap gap-2"><Button asChild><Link to="/admin/money">Open money</Link></Button><Button asChild variant="outline"><Link to="/admin/money?tab=prices">Change prices</Link></Button></div></section>
    </div>
    <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">{facts.map(([label, value, to]) => <Link key={label} to={to} className="workspace-card p-4 transition-colors hover:border-primary/50 md:p-5"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="mt-2 text-3xl font-extrabold tracking-tight tabular-nums">{users.error ? "?" : waiting ? "…" : value}</dd></Link>)}</dl>
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <section aria-label="Newest members" className="workspace-card p-5 md:p-6"><h2 className="text-lg font-bold">Newest members</h2>{users.error ? <p role="alert" className="mt-3 text-sm text-destructive">Members could not load.</p> : waiting ? <p className="mt-3 text-sm text-muted-foreground">Loading members…</p> : !newest.length ? <p className="mt-3 text-sm text-muted-foreground">New members appear here when they sign up.</p>
        : <ul className="mt-3 space-y-1">{newest.map(row => <li key={row.id} className="flex items-center gap-3 py-2"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-secondary workspace-accent"><UserRound size={16} /></span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{row.name || row.email || "New member"}</span><span className="text-xs text-muted-foreground">{setupUnfinished(row) ? "Hasn't finished signing up" : "Ready to train"}</span></span><span className="text-xs text-muted-foreground">{shortDay(timestampMillis(row.createdAt))}</span></li>)}</ul>}</section>
      <section aria-label="Your team" className="workspace-card p-5 md:p-6"><div className="flex items-center justify-between gap-3"><h2 className="text-lg font-bold">Your team</h2><Link to="/admin/users?show=staff" className="text-sm font-semibold workspace-accent">Manage</Link></div>{waiting ? <p className="mt-3 text-sm text-muted-foreground">Loading your team…</p> : <ul className="mt-3 space-y-1">{crew.slice(0, 6).map(row => <li key={row.id} className="flex items-center gap-3 py-2"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-secondary text-sm font-bold workspace-accent">{String(row.name || row.email || "?")[0].toUpperCase()}</span><span className="min-w-0 flex-1 truncate text-sm font-semibold">{row.name || row.email}</span><span className="text-xs text-muted-foreground">{ROLE_META[staff.get(row.id)!]?.label ?? "Team"}</span></li>)}{crew.length <= 1 && <li className="pt-2 text-sm text-muted-foreground">Bring in coaches, support staff or a moderator from Members & team. Each one gets their own workspace.</li>}</ul>}</section>
    </div>
  </div>;
}
