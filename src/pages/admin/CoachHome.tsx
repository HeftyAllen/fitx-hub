import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CalendarDays, Dumbbell, MessageCircle, UserPlus, Users, UtensilsCrossed } from "lucide-react";
import { collection, limit, onSnapshot, orderBy, query, usingPostgres, where } from "@/lib/data/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useRows } from "@/hooks/useRows";
import { useCommunityGroups } from "@/hooks/useCommunity";
import AdminHeader from "@/components/admin/AdminHeader";
import { Button } from "@/components/ui/button";
import { memberGreetingName } from "@/lib/member-identity";
import { DUE_TONE, mostUrgent, type CheckIn } from "@/lib/coach-day";
import InviteCard from "@/components/coach/InviteCard";
import { initials } from "@/components/admin/Person";
import { parseProgramme, programmeSchedule, type CoachAssignment, type CoachingProgramme, type ProgrammeResponse } from "@/lib/coaching";
import { parseActivity, type CommunityActivity } from "@/lib/community";
import { countOf } from "@/lib/units";

interface Notes { checkIn?: CheckIn; programmes?: CoachingProgramme[]; responses?: ProgrammeResponse[] }

const START = [["Build a workout", "Put a plan together before your first member joins.", "/admin/content", Dumbbell], ["Write a recipe", "The calories and allergens are worked out for you.", "/admin/content?tab=recipes", UtensilsCrossed], ["Start a group", "One place for classes, workouts and messages.", "/admin/community", Users]] as const;

/** Who to speak to today, what they've finished, and the classes coming up. */
export default function CoachHome() {
  const { user, userProfile } = useAuth(), uid = user?.uid ?? "", first = memberGreetingName(userProfile, user?.displayName);
  const list = useRows(`assignments:${uid}`, () => uid ? query(collection(db, "coachAssignments"), where("coachId", "==", uid)) : null);
  const { groups } = useCommunityGroups(uid, "coach", true);
  const [notes, setNotes] = useState<Record<string, Notes>>({}), [classes, setClasses] = useState<Record<string, CommunityActivity[]>>({});
  const members = list.rows.filter(row => row.status === "active") as unknown as CoachAssignment[];
  const ids = members.map(member => member.id).sort().join(), groupIds = groups.map(group => group.id).sort().join();
  useEffect(() => {
    setNotes({});
    const put = (id: string, part: Notes) => setNotes(old => ({ ...old, [id]: { ...old[id], ...part } })), quiet = () => {};
    const stops = ids.split(",").filter(Boolean).flatMap(id => { const place = (name: string) => collection(db, "coachAssignments", id, name); return [
      onSnapshot(query(place("checkIns"), orderBy("createdAt", "desc"), limit(1)), snap => put(id, { checkIn: snap.docs[0]?.data() }), quiet),
      onSnapshot(place("programmes"), snap => put(id, { programmes: snap.docs.flatMap(item => parseProgramme(item.id, item.data()) ?? []) }), quiet),
      onSnapshot(place("responses"), snap => put(id, { responses: snap.docs.map(item => ({ ...item.data(), id: item.id }) as ProgrammeResponse) }), quiet)]; });
    return () => stops.forEach(stop => stop());
  }, [ids]);
  useEffect(() => {
    setClasses({});
    const stops = groupIds.split(",").filter(Boolean).map(id => onSnapshot(query(collection(db, "communityGroups", id, "activities"), orderBy("createdAt", "desc"), limit(60)), snap => setClasses(old => ({ ...old, [id]: snap.docs.flatMap(item => parseActivity(item.id, item.data()) ?? []) })), () => {}));
    return () => stops.forEach(stop => stop());
  }, [groupIds]);
  const ordered = mostUrgent(members, Object.fromEntries(Object.entries(notes).map(([id, note]) => [id, note.checkIn])));
  const now = ordered.filter(item => ["late", "today", "never"].includes(item.due.state)).length, soon = Date.now() - 36e5, week = Date.now() + 7 * 864e5;
  const coming = [
    ...groups.flatMap(group => (classes[group.id] ?? []).filter(item => item.kind === "class" && item.status === "published").map(item => ({ id: item.id, title: item.title, at: item.startsAt, who: group.name, to: `/admin/community?group=${group.id}` }))),
    ...members.flatMap(member => (notes[member.id]?.programmes ?? []).filter(item => item.kind === "class" && item.status === "published").map(item => ({ id: item.id, title: item.title, at: item.startsAt, who: member.memberName, to: `/admin/coaching?member=${member.id}` }))),
  ].filter(item => Date.parse(item.at) > soon && Date.parse(item.at) < week).sort((a, b) => a.at.localeCompare(b.at));
  const words = members.flatMap(member => (notes[member.id]?.responses ?? []).filter(item => item.feedback).map(item => ({ ...item, member, title: notes[member.id]?.programmes?.find(plan => item.id === plan.id)?.title }))).slice(0, 5);
  return <div className="space-y-6">
    <AdminHeader title={`${first ? `${first}, h` : "H"}ere's your day`} actions={<Button asChild><Link to="/admin/coaching">Open my members</Link></Button>}>{list.loading ? "Loading your members…" : !members.length ? usingPostgres ? "Send your code to the people you train, and they show up here." : "You don't have any members yet." : now ? `${countOf(now, "member")} ${now === 1 ? "needs" : "need"} a check-in today.` : "Nobody is due for a check-in today."}</AdminHeader>
    {list.error && <p role="alert" className="text-sm text-destructive">Your members could not load. Check your connection.</p>}
    {!list.loading && !list.error && !members.length && (usingPostgres ? <><InviteCard /><section aria-label="Get started" className="grid grid-cols-1 gap-3 sm:grid-cols-3">{START.map(([title, text, to, Icon]) => <Link key={title} to={to} className="workspace-card group p-5 transition-colors hover:border-[hsl(var(--workspace)/.6)]"><Icon size={22} className="workspace-accent" /><p className="mt-4 flex items-center gap-2 font-bold">{title}<ArrowRight size={15} className="text-muted-foreground transition-transform group-hover:translate-x-1" /></p><p className="mt-1 text-sm text-muted-foreground">{text}</p></Link>)}</section></>
      : <div className="workspace-card p-10 text-center"><Users size={30} className="mx-auto workspace-accent" /><p className="mt-3 font-semibold">Your members will show up here</p><p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">An administrator assigns people to you. Until then you can build workouts and meal plans in the plan studio.</p><Button asChild variant="outline" className="mt-4"><Link to="/admin/content">Open plan studio</Link></Button></div>)}
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <section aria-label="Your members" className="grid grid-cols-1 gap-3 sm:grid-cols-2">{ordered.map(({ member, due }) => {
        const note = notes[member.id] ?? {}, shared = (note.programmes ?? []).filter(item => item.status === "published"), done = shared.filter(plan => note.responses?.some(item => item.status === "completed" && item.id === plan.id)).length;
        return <Link key={member.id} to={`/admin/coaching?member=${member.id}`} data-tone={DUE_TONE[due.state]} className="workspace-card group flex flex-col gap-4 p-5 transition-colors hover:border-[hsl(var(--tone)/.6)]">
          <span className="flex items-center gap-3"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[hsl(var(--tone)/.14)] font-bold text-[hsl(var(--tone))]">{initials(member.memberName)}</span><span className="min-w-0 flex-1"><span className="block truncate font-bold">{member.memberName}</span><span className="block truncate text-[13px] text-muted-foreground">{member.goal || "No goal written down"}</span></span><ArrowRight size={16} className="text-muted-foreground" /></span>
          <span className="flex items-center justify-between gap-3 text-sm"><span className="font-semibold text-[hsl(var(--tone))]">{due.text}</span><span className="text-[13px] text-muted-foreground">{shared.length ? `${done} of ${shared.length} finished` : "Nothing shared yet"}</span></span>
          <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-secondary"><span className="block h-full rounded-full bg-[hsl(var(--tone))]" style={{ width: `${shared.length ? done / shared.length * 100 : 0}%` }} /></span></Link>; })}</section>
      {members.length > 0 && <aside className="space-y-5">
        <section aria-label="Classes this week" className="workspace-card p-5"><h2 className="flex items-center gap-2 text-sm font-bold"><CalendarDays size={16} className="workspace-accent" />Classes this week</h2>{!coming.length ? <p className="mt-3 text-sm text-muted-foreground">Nothing planned. Add a class from a member's page or one of your groups.</p> : <ul className="mt-3 space-y-3">{coming.map(item => <li key={`${item.who}${item.id}`}><Link to={item.to} className="block rounded-lg hover:opacity-80"><span className="block text-sm font-semibold">{item.title}</span><span className="text-xs text-muted-foreground">{programmeSchedule(item.at)}, {item.who}</span></Link></li>)}</ul>}</section>
        <section aria-label="What members said" className="workspace-card p-5"><h2 className="flex items-center gap-2 text-sm font-bold"><MessageCircle size={16} className="workspace-accent" />What members said</h2>{!words.length ? <p className="mt-3 text-sm text-muted-foreground">Feedback on the programmes you share shows up here.</p> : <ul className="mt-3 space-y-4">{words.map(item => <li key={`${item.member.id}${item.id}`} className="text-sm"><p className="line-clamp-4 break-words">“{item.feedback}”</p><p className="mt-1 text-xs text-muted-foreground">{item.member.memberName}{item.title ? `, on ${item.title}` : ""}</p></li>)}</ul>}</section>
        {usingPostgres && <Link to="/admin/coaching" className="workspace-card flex items-center gap-3 p-4 text-sm font-semibold hover:bg-secondary/50"><UserPlus size={17} className="workspace-accent" /><span className="flex-1">Invite more people</span><ArrowRight size={15} className="text-muted-foreground" /></Link>}
        <Link to="/admin/content" className="workspace-card flex items-center gap-3 p-4 text-sm font-semibold hover:bg-secondary/50"><Dumbbell size={17} className="workspace-accent" /><span className="flex-1">Build a workout or meal plan</span><ArrowRight size={15} className="text-muted-foreground" /></Link>
      </aside>}
    </div>
  </div>;
}
