import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Download, Search, UserPlus } from "lucide-react";
import Papa from "papaparse";
import { toast } from "sonner";
import { collection, doc, serverTimestamp, setDoc } from "@/lib/data/firestore";
import { db } from "@/lib/firebase";
import { useAdmin } from "@/hooks/useAdmin";
import { useAuth } from "@/contexts/AuthContext";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { useOnline } from "@/hooks/useOnline";
import { teamError, useRows } from "@/hooks/useRows";
import { logActivity } from "@/lib/activity";
import { timestampMillis } from "@/lib/community";
import { activeThisWeek, joinedThisWeek, setupUnfinished } from "@/lib/member-counts";
import { planName, shortDay } from "@/lib/money";
import { ROLE_META, type AdminRole } from "@/lib/permissions";
import { countOf } from "@/lib/units";
import { sectionLabel } from "@/components/admin/AdminLayout";
import AdminHeader from "@/components/admin/AdminHeader";
import AdminTabs from "@/components/admin/AdminTabs";
import MemberSheet, { accountName, inApp, seen, type Account } from "@/components/admin/MemberSheet";
import Person from "@/components/admin/Person";
import RolePicker, { ROLES, ROLE_TONE } from "@/components/admin/RolePicker";
import { useMoney } from "@/components/admin/money/useMoney";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Filter = "all" | "online" | "new" | "active" | "away" | "setup" | "suspended";
const FILTERS: [Filter, string, (row: Account) => boolean][] = [
  ["all", "Everyone", () => true], ["online", "Here now", inApp], ["active", "Active this week", row => activeThisWeek(row)], ["new", "New this week", row => joinedThisWeek(row)],
  ["away", "Not seen for 30 days", row => timestampMillis(row.lastLoginAt) < Date.now() - 30 * 864e5 && !joinedThisWeek(row)], ["setup", "Didn't finish signing up", row => setupUnfinished(row)], ["suspended", "Suspended", row => !!row.suspended],
];
const SORTS = { seen: "Last here", new: "Newest", name: "Name" } as const;

/** Brings an existing member onto the team. They accept it in the app. */
function AddToTeam({ members, onClose }: { members: Account[]; onClose: () => void }) {
  const { user } = useAuth(), [find, setFind] = useState(""), [who, setWho] = useState<Account | null>(null), [role, setRole] = useState<AdminRole | "">(""), [busy, setBusy] = useState(false), [problem, setProblem] = useState("");
  const text = find.trim().toLowerCase(), found = text ? members.filter(row => `${row.name ?? ""} ${row.email ?? ""} ${row.memberCode ?? ""}`.toLowerCase().includes(text)).slice(0, 5) : [];
  async function send() {
    if (!who || !role) return; setBusy(true); setProblem("");
    try { await setDoc(doc(db, "users", who.id, "adminInvites", `inv_${Date.now()}`), { role, invitedByEmail: user?.email ?? null, invitedByUid: user?.uid ?? null, invitedAt: serverTimestamp() }); void logActivity("admin.invite.send", { uid: who.id, role }); toast.success(`Invitation sent to ${accountName(who)}`); onClose(); }
    catch (error) { setProblem(teamError(error, "The invitation could not be sent. Try again.")); setBusy(false); }
  }
  return <Dialog open onOpenChange={next => !next && !busy && onClose()}><DialogContent className="workspace-shell max-h-[92vh] overflow-y-auto sm:max-w-lg" data-role="admin"><DialogHeader><DialogTitle>Add someone to your team</DialogTitle><DialogDescription>They need their own account in the app first. They'll see your invitation the next time they open it.</DialogDescription></DialogHeader>
    {who ? <div className="flex items-center gap-3 rounded-xl bg-secondary/60 p-3"><Person name={accountName(who)} photo={who.photoURL} /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{accountName(who)}</span><span className="block truncate text-xs text-muted-foreground">{who.email}</span></span><Button size="sm" variant="ghost" onClick={() => setWho(null)}>Change</Button></div>
      : <div className="space-y-2"><Label htmlFor="team-find">Who</Label><Input id="team-find" autoFocus placeholder="Type their name or email" value={find} onChange={event => setFind(event.target.value)} />{text && <ul className="divide-y divide-border rounded-xl border border-border">{found.map(row => <li key={row.id}><button className="flex w-full items-center gap-3 p-3 text-left hover:bg-secondary/50" onClick={() => setWho(row)}><Person name={accountName(row)} photo={row.photoURL} size="h-8 w-8" /><span className="min-w-0"><span className="block truncate text-sm font-semibold">{accountName(row)}</span><span className="block truncate text-xs text-muted-foreground">{row.email}</span></span></button></li>)}{!found.length && <li className="p-3 text-sm text-muted-foreground">No member matches. Ask them to sign up first.</li>}</ul>}</div>}
    <div className="space-y-2"><p className="text-sm font-medium">What they'll do</p><RolePicker value={role} onChange={setRole} /></div>{problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
    <DialogFooter><Button variant="outline" disabled={busy} onClick={onClose}>Cancel</Button><Button disabled={!who || !role || busy} onClick={() => void send()}>{busy ? "Sending…" : "Send invitation"}</Button></DialogFooter></DialogContent></Dialog>;
}

export default function AdminUsers() {
  const { role, canManageSystem } = useAdmin(), { config } = useFeatureAccess(), online = useOnline(), money = useMoney(), [params, setParams] = useSearchParams();
  const users = useRows("people", () => collection(db, "users")), team = useRows("people-team", () => collection(db, "admins"));
  const [search, setSearch] = useState(""), [sort, setSort] = useState<keyof typeof SORTS>("seen"), [show, setShow] = useState(40), [adding, setAdding] = useState(false);
  const asked = params.get("show") ?? "all", tab = asked === "staff" && canManageSystem ? "team" : "members", filter = FILTERS.find(([id]) => id === asked)?.[0] ?? "all", selected = params.get("member") ?? "";
  const go = (change: { show?: string; member?: string }) => { const next = { show: asked, member: selected, ...change }; setParams(Object.fromEntries(Object.entries(next).filter(([key, value]) => value && !(key === "show" && value === "all"))), { replace: true }); };
  const accounts = useMemo<Account[]>(() => { const roles = new Map(team.rows.map(row => [row.id, (row.role ?? "readonly") as AdminRole])); return users.rows.filter(row => !row.deleted).map(row => ({ ...row, id: row.id, role: roles.get(row.id) })); }, [users.rows, team.rows]);
  const payers = useMemo(() => new Map(money.members.map(item => [item.uid, item])), [money.members]);
  // Administrators see their team on its own tab. A moderator needs everyone in one list.
  const members = canManageSystem ? accounts.filter(row => !row.role) : accounts, crew = accounts.filter(row => row.role), text = search.trim().toLowerCase(), match = FILTERS.find(([id]) => id === filter)![2];
  const list = members.filter(row => match(row) && (!text || `${row.name ?? ""} ${row.email ?? ""} ${row.memberCode ?? ""} ${row.id}`.toLowerCase().includes(text))).sort((a, b) => sort === "name" ? accountName(a).localeCompare(accountName(b)) : sort === "new" ? timestampMillis(b.createdAt) - timestampMillis(a.createdAt) : timestampMillis(b.lastLoginAt) - timestampMillis(a.lastLoginAt));
  const loading = users.loading || team.loading, failed = users.error || team.error, chosen = accounts.find(row => row.id === selected), admins = crew.filter(row => row.role === "admin").length;
  const plan = (row: Account) => { const at = payers.get(row.id)?.at; return !at ? null : at.standing === "free" ? ["Free", "blue"] : at.standing === "trial" ? ["Trial", "amber"] : [planName(config, at.plan), at.plan === "pro" ? "amber" : "violet"]; };
  function download() {
    const csv = Papa.unparse(list.map(row => ({ Name: row.name ?? "", Email: row.email ?? "", "Member ID": row.memberCode ?? row.id, ...(canManageSystem ? { Plan: plan(row)?.[0] ?? "" } : {}), Joined: timestampMillis(row.createdAt) ? new Date(timestampMillis(row.createdAt)).toISOString().slice(0, 10) : "", "Last here": timestampMillis(row.lastLoginAt) ? new Date(timestampMillis(row.lastLoginAt)).toISOString().slice(0, 10) : "", Suspended: row.suspended ? "Yes" : "No" })), { escapeFormulae: true });
    const link = document.createElement("a"), url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv" })); link.href = url; link.download = "members.csv"; link.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  return <div className="space-y-6">
    <AdminHeader title={sectionLabel("users", role)} actions={tab === "team" ? <Button className="gap-2" disabled={!online} onClick={() => setAdding(true)}><UserPlus size={16} />Add someone</Button> : <Button variant="outline" className="gap-2" disabled={!list.length} onClick={download}><Download size={15} />Download list</Button>}>{role === "moderator" ? "Find a member, see what they've been doing, and suspend or reinstate them." : tab === "team" ? "The people who help you run the gym. Each role gets its own workspace." : "Open anyone to see their plan, progress and what they've been doing."}</AdminHeader>
    {canManageSystem && <AdminTabs label="People" tabs={[["members", `Members${loading ? "" : ` (${members.length})`}`], ["team", `Team${loading ? "" : ` (${crew.length})`}`]] as const} value={tab} onChange={next => { setShow(40); go({ show: next === "team" ? "staff" : "all", member: "" }); }} />}
    {failed && <p role="alert" className="text-sm text-destructive">Members could not load. Check your connection.</p>}
    {tab === "team" ? <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2">{ROLES.map(id => { const people = crew.filter(row => row.role === id); return <section key={id} aria-label={ROLE_META[id].label} data-tone={ROLE_TONE[id]} className="workspace-card border-t-4 !border-t-[hsl(var(--tone))] p-5"><div className="flex items-baseline justify-between gap-3"><h2 className="font-bold">{ROLE_META[id].label}</h2><span className="text-xs text-muted-foreground">{ROLE_META[id].workspace}</span></div><p className="mt-1 text-sm text-muted-foreground">{ROLE_META[id].blurb}</p>
      <ul className="mt-4 space-y-1">{people.map(row => <li key={row.id}><button onClick={() => go({ member: row.id })} className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-secondary/60"><Person name={accountName(row)} photo={row.photoURL} here={inApp(row)} /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{accountName(row)}</span><span className="block truncate text-xs text-muted-foreground">{row.email}</span></span><span className="shrink-0 text-xs text-muted-foreground">{seen(row.lastLoginAt)}</span></button></li>)}{!people.length && <li className="py-2 text-sm text-muted-foreground">{loading ? "Loading…" : "Nobody yet."}</li>}</ul></section>; })}</div>
    : <><div className="space-y-3"><div className="flex flex-wrap gap-3"><div className="relative min-w-0 flex-1 basis-60 sm:max-w-sm"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Search members" placeholder="Search name, email or member ID…" className="pl-9" value={search} onChange={event => { setSearch(event.target.value); setShow(40); }} /></div><select aria-label="Sort by" className="admin-select !w-auto" value={sort} onChange={event => setSort(event.target.value as keyof typeof SORTS)}>{Object.entries(SORTS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></div>
        <div role="group" aria-label="Show" className="flex max-w-full gap-1 overflow-x-auto scrollbar-hide">{FILTERS.map(([id, label, test]) => <button key={id} aria-pressed={filter === id} onClick={() => { setShow(40); go({ show: id }); }} className={`shrink-0 rounded-lg px-3 py-2 text-xs font-semibold ${filter === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary"}`}>{label} <span className="tabular-nums">{loading ? "" : members.filter(test).length}</span></button>)}</div></div>
      <div className="workspace-card overflow-hidden">{loading ? <p role="status" className="p-6 text-sm text-muted-foreground">Loading members…</p> : !list.length ? <p className="p-12 text-center text-sm text-muted-foreground">{text ? "Nobody matches that search." : "Nobody here right now."}</p> : <ul className="divide-y divide-border">{list.slice(0, show).map(row => { const pill = plan(row); return <li key={row.id}><button onClick={() => go({ member: row.id })} className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-secondary/50 sm:gap-4 sm:px-5"><Person name={accountName(row)} photo={row.photoURL} here={inApp(row)} />
        <span className="min-w-0 flex-1"><span className="flex items-center gap-2"><span className="truncate text-sm font-semibold">{accountName(row)}</span>{row.suspended ? <span className="shrink-0 rounded-full bg-destructive/15 px-2 py-0.5 text-xs font-semibold text-destructive">Suspended</span> : row.role ? <span className="shrink-0 text-xs font-semibold workspace-accent">{ROLE_META[row.role]?.label}</span> : setupUnfinished(row) ? <span className="shrink-0 text-xs font-semibold text-tone-amber">Setup incomplete</span> : null}</span><span className="block truncate text-xs text-muted-foreground">{row.email || "No email address"}</span></span>
        {pill && <span data-tone={pill[1]} className="shrink-0 rounded-full bg-[hsl(var(--tone)/.13)] px-2.5 py-1 text-xs font-semibold text-[hsl(var(--tone))]">{pill[0]}</span>}<span className="hidden w-28 shrink-0 text-right text-xs text-muted-foreground md:block">{timestampMillis(row.createdAt) ? `Joined ${shortDay(timestampMillis(row.createdAt))}` : ""}</span><span className="hidden w-20 shrink-0 text-right text-xs text-muted-foreground sm:block">{seen(row.lastLoginAt)}</span></button></li>; })}</ul>}
        {list.length > show && <button className="w-full border-t border-border p-3 text-sm font-semibold text-primary" onClick={() => setShow(show + 40)}>Show more of {countOf(list.length, "member")}</button>}</div></>}
    {chosen && <MemberSheet key={`${chosen.id}${chosen.role ?? ""}`} account={chosen} payer={payers.get(chosen.id)} lastAdmin={chosen.role === "admin" && admins === 1} onClose={() => go({ member: "" })} />}
    {adding && <AddToTeam members={accounts.filter(row => !row.role && !row.suspended)} onClose={() => setAdding(false)} />}
  </div>;
}
