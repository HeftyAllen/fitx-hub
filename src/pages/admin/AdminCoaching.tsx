import { useEffect, useState } from "react";
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  setDoc,
  serverTimestamp,
  updateDoc,
  usingPostgres,
  type DocumentData,
} from "@/lib/data/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useAdmin } from "@/hooks/useAdmin";
import { useLastCheckIns } from "@/hooks/useLastCheckIns";
import { useOnline } from "@/hooks/useOnline";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ArrowLeft, ArrowUpRight, CheckCircle2, Copy, Pencil, Search } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { sectionLabel } from "@/components/admin/AdminLayout";
import AdminHeader from "@/components/admin/AdminHeader";
import CoachProgrammeStudio from "@/components/admin/CoachProgrammeStudio";
import type { CoachAssignment } from "@/lib/coaching";
import { useQuery } from "@tanstack/react-query";
import AdminTabs from "@/components/admin/AdminTabs";
import ConfirmDialog from "@/components/ConfirmDialog";
import InviteCard, { copyText } from "@/components/coach/InviteCard";
import { initials } from "@/components/admin/Person";
import { coachCodes, joinLink, showCode } from "@/lib/coach-codes";
import { checkInDue, DUE_TONE, mostUrgent } from "@/lib/coach-day";
import { countOf } from "@/lib/units";

type Row = DocumentData & { id: string };
export default function AdminCoaching() {
  const { user } = useAuth();
  const { role, canManageSystem } = useAdmin();
  const online = useOnline();
  const [assignments, setAssignments] = useState<CoachAssignment[]>([]);
  const [members, setMembers] = useState<Row[]>([]);
  const [team, setTeam] = useState<Row[] | null>(null);
  const [notes, setNotes] = useState<Row[]>([]);
  const [params, setParams] = useSearchParams(), active = params.get("member") ?? "", setActive = (id: string) => setParams(id ? { member: id } : {}, { replace: true });
  const [memberId, setMemberId] = useState("");
  const [coachId, setCoachId] = useState("");
  const [goal, setGoal] = useState("");
  const [note, setNote] = useState("");
  const [nextDate, setNextDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState(""), [show, setShow] = useState<"active" | "archived">("active"), [tab, setTab] = useState<"programmes" | "check-ins">("programmes"), [ending, setEnding] = useState(false);
  const { data: codes } = useQuery({ queryKey: ["coach-codes", team?.length], queryFn: coachCodes.all, enabled: usingPostgres && canManageSystem && !!team, staleTime: 6e4, retry: 1 });
  const last = useLastCheckIns(assignments.filter(item => item.status === "active").slice(0, 100).map(item => item.id));
  useEffect(() => {
    if (!user || !role) return;
    setAssignments([]);
    setNotes([]);
    const q = query(
      collection(db, "coachAssignments"),
      ...(canManageSystem ? [] : [where("coachId", "==", user.uid)]),
    );
    const stop = onSnapshot(
      q,
      (snap) => {
        setAssignments(snap.docs.map((d) => ({ ...d.data(), id: d.id }) as CoachAssignment));
        setError("");
      },
      () =>
        setError(
          "Assignments could not load. Check your connection and access.",
        ),
    );
    const stops = [stop];
    if (canManageSystem) {
      stops.push(
        onSnapshot(
          collection(db, "users"),
          (snap) =>
            setMembers(snap.docs.map((d) => ({ ...d.data(), id: d.id }))),
          () => setError("Could not load the member directory."),
        ),
      );
      stops.push(
        onSnapshot(
          collection(db, "admins"),
          (snap) => setTeam(snap.docs.map((d) => ({ ...d.data(), id: d.id }))),
          () => setError("Could not load coaches."),
        ),
      );
    }
    return () => stops.forEach((s) => s());
  }, [user, role, canManageSystem]);
  useEffect(() => {
    setNote("");
    setNextDate("");
    setNotes([]);
    if (!active) return;
    return onSnapshot(
      query(
        collection(db, "coachAssignments", active, "checkIns"),
        orderBy("createdAt", "desc"),
        limit(30),
      ),
      (snap) => setNotes(snap.docs.map((d) => ({ ...d.data(), id: d.id }))),
      () => setError("Could not load these check-ins."),
    );
  }, [active]);
  const nameOf = (id: string) => { const person = members.find((m) => m.id === id); return String(person?.name || person?.email || id); };
  const byName = (a: Row, b: Row) => nameOf(a.id).localeCompare(nameOf(b.id), undefined, { sensitivity: "base" });
  const coaches = (team ?? []).filter((person) => person.role === "coach").sort(byName);
  // Team members and deleted accounts can't be given a coach.
  const assignable = members.filter((m) => !m.deleted && !team?.some((person) => person.id === m.id)).sort(byName);
  const selected = assignments.find((r) => r.id === active);
  async function assign() {
    if (!canManageSystem || !online || !memberId || !coachId) return;
    setSaving(true);
    try {
      const member = members.find((m) => m.id === memberId);
      const id = `${coachId}_${memberId}`;
      await setDoc(doc(db, "coachAssignments", id), {
        coachId,
        memberId,
        memberName: member?.name || member?.email || "Member",
        coachName: members.find(member => member.id === coachId)?.name || "Your coach",
        goal: goal.trim(),
        status: "active",
        createdAt: serverTimestamp(),
        assignedBy: user?.uid,
      });
      setActive(id);
      setGoal("");
      toast.success("Member assigned to coach");
    } catch {
      toast.error("Assignment failed. Check your permissions and connection.");
    } finally {
      setSaving(false);
    }
  }
  async function saveNote() {
    if (
      !selected ||
      !user ||
      !note.trim() ||
      !online ||
      (selected.coachId !== user.uid && !canManageSystem)
    )
      return;
    setSaving(true);
    try {
      await setDoc(
        doc(collection(db, "coachAssignments", selected.id, "checkIns")),
        {
          coachId: user.uid,
          body: note.trim(),
          nextDate: nextDate || null,
          createdAt: serverTimestamp(),
        },
      );
      setNote("");
      setNextDate("");
      toast.success("Check-in recorded");
    } catch {
      toast.error("Could not save this check-in.");
    } finally {
      setSaving(false);
    }
  }
  async function end() {
    if (!selected || !online) return;
    try {
      if (usingPostgres) await coachCodes.end(selected.id); else await updateDoc(doc(db, "coachAssignments", selected.id), { status: "archived" });
      toast.success(`Coaching with ${selected.memberName} has ended`);
    } catch { toast.error("That did not save. Check your connection and try again."); }
  }
  async function restart() {
    if (!selected || !online) return;
    try { await updateDoc(doc(db, "coachAssignments", selected.id), { status: "active" }); setShow("active"); toast.success(`${selected.memberName} is being coached again`); }
    catch { toast.error("That did not save. The coach may have left the team."); }
  }
  const listed = mostUrgent(assignments.filter(item => item.status === show && `${item.memberName} ${item.goal} ${item.coachName ?? ""}`.toLowerCase().includes(search.trim().toLowerCase())), Object.fromEntries(Object.entries(last).map(([id, note]) => [id, note ?? undefined])));
  const ended = assignments.filter(item => item.status !== "active").length, select = "mt-1.5 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm";
  const open = (id: string) => { setActive(id); setTab("programmes"); if (window.innerWidth < 1024) window.scrollTo({ top: 0 }); };
  return (
    <div className="space-y-6">
      <div className={selected ? "hidden lg:block" : ""}><AdminHeader title={sectionLabel("coaching", role)} actions={<Button asChild variant="outline"><Link to="/admin/content">Open plan studio <ArrowUpRight size={15} className="ml-2" /></Link></Button>}>
        {canManageSystem ? "Which coach looks after which member. Members can also connect by themselves with a coach's code." : "Open a member to share workouts, classes and meal plans, and to write down your check-ins."}
      </AdminHeader></div>
      {!online && <p className="rounded-xl bg-secondary p-4 text-sm">You're offline. You can read what was loaded before. Reconnect to make changes.</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {canManageSystem && (
        <section className={`workspace-card p-5 md:p-6 ${selected ? "hidden lg:block" : ""}`}>
          <h2 className="mb-4 text-lg font-bold">Assign a member</h2>
          {team && !coaches.length && <p className="mb-4 rounded-xl bg-secondary p-4 text-sm">Nobody has the Coach role yet. Give someone the role in <Link to="/admin/users" className="font-semibold text-primary underline">Members & team</Link> first, then come back here.</p>}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <label className="text-sm font-medium">Member<select aria-label="Member to assign" className={select} value={memberId} onChange={(e) => setMemberId(e.target.value)}><option value="">Select member</option>{assignable.map((m) => <option key={m.id} value={m.id}>{nameOf(m.id)}</option>)}</select></label>
            <label className="text-sm font-medium">Coach<select aria-label="Assigned coach" className={select} value={coachId} onChange={(e) => setCoachId(e.target.value)}><option value="">Select coach</option>{coaches.map((c) => <option key={c.id} value={c.id}>{nameOf(c.id)}</option>)}</select></label>
            <label className="text-sm font-medium">Shared goal<Input className="mt-1.5 h-11" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Build a steady routine" maxLength={300} /></label>
            <Button className="workspace-button h-11 self-end" onClick={assign} disabled={!online || !memberId || !coachId || saving}>Assign member</Button>
          </div>
          {!!codes?.length && <div className="mt-6 border-t border-border pt-5"><h3 className="text-sm font-bold">Coach codes</h3><p className="mt-1 text-sm text-muted-foreground">Members type a code, or open its link, to connect to that coach by themselves.</p>
            <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">{codes.map(item => <li key={item.coach} className="flex items-center gap-3 rounded-xl border border-border px-4 py-2.5"><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{nameOf(item.coach)}</span><span className="text-sm tabular-nums tracking-wider text-muted-foreground">{item.open ? showCode(item.code) : "Switched off"}</span></span>{item.open && <Button variant="ghost" size="icon" aria-label={`Copy the link of ${nameOf(item.coach)}`} onClick={() => copyText(joinLink(item.code), "Link copied")}><Copy size={16} /></Button>}</li>)}</ul></div>}
        </section>
      )}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className={`space-y-5 ${selected ? "hidden lg:block" : ""}`}>
          <section aria-label="Member list" className="workspace-card p-4">
            <div className="flex items-baseline justify-between gap-3 px-1"><h2 className="font-bold">{show === "active" ? countOf(assignments.length - ended, "member") : `${ended} ended`}</h2>{(ended > 0 || show === "archived") && <button type="button" onClick={() => setShow(value => value === "active" ? "archived" : "active")} className="min-h-9 text-sm font-semibold text-muted-foreground hover:text-foreground">{show === "active" ? `Show ${ended} ended` : "Show active"}</button>}</div>
            <div className="relative mb-2 mt-3"><Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Find assigned member" value={search} onChange={event => setSearch(event.target.value)} placeholder="Find a member" className="h-11 pl-9" /></div>
            {!listed.length ? <p className="px-1 py-6 text-sm text-muted-foreground">{search ? `Nobody called “${search}”.` : canManageSystem ? "Nobody is being coached yet." : usingPostgres ? "Nobody yet. Send your code and they show up here." : "No members yet."}</p>
              : <ul className="space-y-1">{listed.map(({ member }) => { const due = member.id in last ? checkInDue(last[member.id] ?? undefined) : null; return <li key={member.id}><button onClick={() => open(member.id)} aria-pressed={active === member.id} data-tone={due ? DUE_TONE[due.state] : "blue"} className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-colors ${active === member.id ? "border-[hsl(var(--workspace)/.5)] bg-[hsl(var(--workspace)/.08)]" : "border-transparent hover:bg-secondary/60"}`}>
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[hsl(var(--tone)/.14)] text-sm font-bold text-[hsl(var(--tone))]">{initials(member.memberName)}</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{member.memberName}</span><span className="block truncate text-[13px] text-muted-foreground">{canManageSystem ? `With ${member.coachName || nameOf(member.coachId)}` : member.goal || "No goal yet"}</span>{show === "active" && due && <span className="block truncate text-xs font-semibold text-[hsl(var(--tone))]">{due.text}</span>}</span></button></li>; })}</ul>}
          </section>
        </div>
        <div className="min-w-0 space-y-5">
          {usingPostgres && role === "coach" && !selected && <InviteCard />}
          {!selected ? (canManageSystem || !usingPostgres) && <section className="workspace-card hidden py-16 text-center text-muted-foreground lg:block"><CheckCircle2 className="mx-auto mb-3" size={30} /><p className="text-sm">Choose a member on the left to open their page.</p></section>
            : <section aria-label={selected.memberName} className="workspace-card p-4 sm:p-5 md:p-6">
              <button type="button" onClick={() => setActive("")} className="mb-3 flex min-h-10 items-center gap-2 text-sm font-semibold text-muted-foreground lg:hidden"><ArrowLeft size={16} />All members</button>
              <div className="flex flex-wrap items-start gap-4"><span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-secondary text-lg font-bold workspace-accent">{initials(selected.memberName)}</span>
                <div className="min-w-0 flex-1 basis-48"><h2 className="break-words text-2xl font-black tracking-tight">{selected.memberName}</h2><Goal key={selected.id} assignment={selected} editable={usingPostgres && selected.status === "active" && online} /></div>
                {selected.status === "active" ? (canManageSystem || usingPostgres) && <Button size="sm" variant="outline" disabled={!online} onClick={() => setEnding(true)}>End coaching</Button> : canManageSystem && <Button size="sm" variant="outline" disabled={!online} onClick={restart}>Start again</Button>}</div>
              {selected.status !== "active" && <p className="mt-4 rounded-xl bg-secondary p-4 text-sm">Coaching has ended, so {selected.memberName} no longer sees what was shared. {usingPostgres ? "They can connect again with the coach's code." : ""}</p>}
              <div className="mb-5 mt-6"><AdminTabs<"programmes" | "check-ins"> label="What to show" tabs={[["programmes", "Programmes"], ["check-ins", `Check-ins${notes.length ? ` (${notes.length})` : ""}`]]} value={tab} onChange={setTab} /></div>
              <div hidden={tab !== "programmes"}><CoachProgrammeStudio key={selected.id} assignment={selected} assignments={assignments} /></div>
              {tab === "check-ins" && <><h3 className="text-lg font-bold">Your check-ins</h3><p className="mt-1 text-sm text-muted-foreground">Private to the coaching team. {selected.memberName} can't see these.</p>
                {selected.status === "active" && <div className="mt-4 space-y-3 rounded-2xl border border-border p-4"><label htmlFor="check-in" className="block text-sm font-semibold">New check-in</label><Textarea id="check-in" value={note} onChange={(e) => setNote(e.target.value)} placeholder="How it's going, what to change, what you agreed" maxLength={4000} className="min-h-24" />
                  <div className="flex flex-wrap items-end justify-between gap-3"><label className="text-sm font-medium">Next check-in<Input aria-label="Next check-in date" className="mt-1" type="date" value={nextDate} onChange={(e) => setNextDate(e.target.value)} /></label><Button className="workspace-button" disabled={!online || !note.trim() || saving} onClick={saveNote}>Save check-in</Button></div></div>}
                <div className="mt-5 space-y-3">{!notes.length ? <p className="text-sm text-muted-foreground">No check-ins yet.</p> : notes.map((n) => <article key={n.id} className="rounded-xl bg-secondary/50 p-4"><p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">{n.body}</p><p className="mt-2 text-[13px] text-muted-foreground">{n.createdAt?.toDate?.().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) || "Saving…"}{n.nextDate ? `. Next one ${new Date(`${n.nextDate}T12:00`).toLocaleDateString(undefined, { day: "numeric", month: "long" })}.` : ""}</p></article>)}</div></>}
            </section>}
        </div>
      </div>
      {selected && <ConfirmDialog open={ending} onOpenChange={setEnding} title={`End coaching with ${selected.memberName}?`} description="They stop seeing the programmes and recipes from this coach, and leave the coach's groups. Nothing is deleted." confirm="End coaching" danger onConfirm={() => void end()} />}
    </div>
  );
}

function Goal({ assignment, editable }: { assignment: CoachAssignment; editable: boolean }) {
  const [editing, setEditing] = useState(false), [text, setText] = useState(assignment.goal), [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); try { await coachCodes.goal(assignment.id, text); setEditing(false); toast.success("Goal saved"); } catch { toast.error("The goal did not save. Check your connection and try again."); } finally { setBusy(false); } };
  if (editing) return <form className="mt-2 flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); void save(); }}><Input aria-label="Goal" autoFocus value={text} maxLength={300} onChange={event => setText(event.target.value)} className="h-10 min-w-0 flex-1 basis-48" /><Button type="submit" className="workspace-button" disabled={busy}>Save</Button><Button type="button" variant="ghost" onClick={() => { setText(assignment.goal); setEditing(false); }}>Cancel</Button></form>;
  return <p className="mt-1 text-sm text-muted-foreground">{assignment.goal || "No goal yet"}{editable && <button type="button" onClick={() => { setText(assignment.goal); setEditing(true); }} className="ml-2 inline-flex min-h-8 items-center gap-1 font-semibold text-foreground"><Pencil size={13} />{assignment.goal ? "Change" : "Add one"}</button>}</p>;
}
