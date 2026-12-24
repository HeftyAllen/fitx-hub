import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertCircle, Apple, CheckCircle2, CreditCard, Download, Dumbbell, KeyRound, Search, ShieldCheck, TrendingUp, X, type LucideIcon } from "lucide-react";
import Papa from "papaparse";
import { collection, limit, orderBy, query } from "@/lib/data/firestore";
import { db } from "@/lib/firebase";
import { useAdmin } from "@/hooks/useAdmin";
import { useRows } from "@/hooks/useRows";
import { activityLabel } from "@/lib/activity";
import { faults, KINDS, kindOf, peoplePerDay, sentence, visits, type Kind, type TrailEvent, type Visit } from "@/lib/activity-trail";
import { timestampMillis } from "@/lib/community";
import { ago } from "@/lib/social";
import { countOf } from "@/lib/units";
import AdminHeader from "@/components/admin/AdminHeader";
import AdminTabs from "@/components/admin/AdminTabs";
import Choice from "@/components/admin/Choice";
import Person from "@/components/admin/Person";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const LOOK: Record<Kind, [LucideIcon, string]> = { training: [Dumbbell, "blue"], food: [Apple, "mint"], progress: [TrendingUp, "violet"], account: [KeyRound, "cyan"], community: [CreditCard, "amber"], team: [ShieldCheck, "amber"], fault: [AlertCircle, "rose"] };
const VIEWS = [["all", "What happened"], ["team", "Team changes"], ["faults", "Faults"]] as const;
const DAY = 864e5, PAGE = 500;
const time = (at: number) => new Date(at).toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit" });
const since = (at: number) => { const text = ago(new Date(at).toISOString()); return / (min|h|d)$/.test(text) ? `${text} ago` : text; };
const dayName = (at: number) => { const now = new Date(), day = new Date(at), gap = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime()) / DAY); return gap === 0 ? "Today" : gap === 1 ? "Yesterday" : day.toLocaleDateString("en-ZA", { weekday: "long", day: "numeric", month: "long" }); };

const groupDays = (list: Visit[]) => list.reduce<Record<string, Visit[]>>((days, visit) => { (days[dayName(visit.to)] ??= []).push(visit); return days; }, {});

/** Who did what, told as short visits instead of a wall of events. Faults and team changes have their own lists. */
export default function AdminActivity() {
  const { sections } = useAdmin(), [params, setParams] = useSearchParams(), [days, setDays] = useState<"1" | "7" | "30">("7"), [size, setSize] = useState(PAGE), [search, setSearch] = useState(""), [kind, setKind] = useState<Kind | "">(""), [only, setOnly] = useState(""), [show, setShow] = useState(40);
  const view = VIEWS.find(([id]) => id === params.get("view"))?.[0] ?? "all", person = params.get("person") ?? "";
  const go = (change: Record<string, string>) => { const next = { view, person, ...change }; setShow(40); setParams(Object.fromEntries(Object.entries(next).filter(([key, value]) => value && !(key === "view" && value === "all"))), { replace: true }); };
  const start = useMemo(() => { const now = new Date(); return new Date(now.getFullYear(), now.getMonth(), now.getDate() - (Number(days) - 1)).getTime(); }, [days]);
  const log = useRows(`trail:${size}`, () => query(collection(db, "activityLogs"), orderBy("createdAt", "desc"), limit(size)));
  const people = useRows("trail-people", () => collection(db, "users"));
  const who = useMemo(() => new Map(people.rows.map(row => [row.id, { name: String(row.name || row.email || ""), photo: row.photoURL as string | undefined, here: timestampMillis(row.lastLoginAt) > Date.now() - 5 * 60_000 }])), [people.rows]);
  const names = (uid: string) => who.get(uid)?.name || undefined, nameOf = (uid: string, email?: string | null) => names(uid) ?? email ?? "Deleted account";
  const loaded = useMemo<TrailEvent[]>(() => log.rows.map(row => ({ id: row.id, userId: row.userId, userEmail: row.userEmail, action: row.action, meta: row.meta, at: timestampMillis(row.createdAt) || Date.now() })), [log.rows]);
  const events = useMemo(() => loaded.filter(event => event.at >= start), [loaded, start]);
  const wanted = search.trim().toLowerCase();
  const matching = events.filter(event => (!person || event.userId === person || event.meta?.uid === person || event.meta?.memberId === person) && (!only || new Date(event.at).toDateString() === only) && (view === "all" ? !kind || kindOf(event.action) === kind : view === "team" ? kindOf(event.action) === "team" : event.action === "app.error")
    && (!wanted || `${nameOf(event.userId, event.userEmail)} ${event.userEmail ?? ""} ${sentence(event, names)} ${activityLabel(event.action)} ${event.action === "app.error" ? `${event.meta?.message} ${event.meta?.page}` : ""}`.toLowerCase().includes(wanted)));
  const chart = peoplePerDay(events, Number(days)), peak = Math.max(1, ...chart.map(item => item.people)), problems = faults(events), oldest = loaded.at(-1)?.at ?? 0, full = loaded.length === size && oldest > start;
  const stories = visits(matching, names), shown = stories.slice(0, show), broken = faults(matching);
  const openTo = (uid: string) => sections.includes("users") && who.has(uid) ? `/admin/users?member=${uid}` : "";
  const download = () => {
    const csv = Papa.unparse(matching.map(event => ({ Time: new Date(event.at).toISOString(), Person: nameOf(event.userId, event.userEmail), Email: event.userEmail ?? "", What: sentence(event, names), Details: event.action === "app.error" ? `${event.meta?.message ?? ""} ${event.meta?.page ?? ""}`.trim() : event.meta?.title ?? "", Event: event.action })), { escapeFormulae: true });
    const link = document.createElement("a"), url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv" })); link.href = url; link.download = "activity.csv"; link.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  };
  const nameButton = (uid: string, email?: string | null) => <button key={uid} className="min-h-7 max-w-full truncate text-left font-bold hover:underline" onClick={() => go({ person: uid })}>{nameOf(uid, email)}</button>;
  return <div className="space-y-6">
    <AdminHeader title="Activity trail" actions={<Button variant="outline" className="gap-2" disabled={!matching.length} onClick={download}><Download size={15} />Download</Button>}>What members and your team did, and anything that broke. New activity appears by itself.</AdminHeader>
    <section aria-label="People each day" className="workspace-card p-5"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-sm font-bold">{days === "1" ? `${countOf(chart[0].people, "person", "people")} in the app today` : "People in the app each day"}</h2><div className="w-60"><Choice hideLabel label="How far back" value={days} options={[["1", "Today"], ["7", "7 days"], ["30", "30 days"]] as const} onChange={value => { setDays(value); setSize(PAGE); setOnly(""); setShow(40); }} /></div></div>
      {days !== "1" && <div className="mt-5 flex h-28 items-end gap-1 sm:gap-1.5">{chart.map(item => { const unknown = full && item.date.getTime() < oldest - DAY, label = item.date.toLocaleDateString("en-ZA", { weekday: "short", day: "numeric", month: "short" }); return <button key={item.day} aria-pressed={only === item.day} aria-label={`${label}: ${unknown ? "not loaded" : countOf(item.people, "person", "people")}`} title={`${label}: ${unknown ? "load older activity to see this day" : countOf(item.people, "person", "people")}`} onClick={() => setOnly(only === item.day ? "" : item.day)} className="group flex h-full min-w-0 flex-1 flex-col justify-end gap-1.5"><span className={`block w-full rounded-t-md transition-colors ${only === item.day ? "bg-[hsl(var(--workspace))]" : item.people ? "bg-[hsl(var(--workspace)/.35)] group-hover:bg-[hsl(var(--workspace)/.6)]" : "bg-secondary"}`} style={{ height: `${Math.max(3, item.people / peak * 80)}%` }} />{days === "7" && <span className="truncate text-xs text-muted-foreground">{item.date.toLocaleDateString("en-ZA", { weekday: "short" })}</span>}</button>; })}</div>}</section>
    <AdminTabs label="Activity" tabs={VIEWS.map(([id, label]) => [id, id === "faults" && problems.length ? `${label} (${problems.length})` : label] as const)} value={view} onChange={next => go({ view: next })} />
    <div className="flex flex-wrap items-center gap-3"><div className="relative w-full sm:w-72"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Search activity" placeholder="Search a person or what they did" className="pl-9" value={search} onChange={event => { setSearch(event.target.value); setShow(40); }} /></div>
      {view === "all" && <select aria-label="Kind of activity" className="admin-select !w-auto" value={kind} onChange={event => { setKind(event.target.value as Kind | ""); setShow(40); }}><option value="">Everything</option>{(Object.keys(KINDS) as Kind[]).map(id => <option key={id} value={id}>{KINDS[id]}</option>)}</select>}
      {person && <span className="flex items-center gap-1 rounded-full bg-secondary py-1 pl-3 pr-1 text-sm">Only {nameOf(person)}{openTo(person) && <Link to={openTo(person)} className="ml-2 font-semibold workspace-accent">Open</Link>}<Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Show everyone" onClick={() => go({ person: "" })}><X size={14} /></Button></span>}
      {only && <span className="flex items-center gap-1 rounded-full bg-secondary py-1 pl-3 pr-1 text-sm">{dayName(new Date(only).getTime())}<Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Show every day" onClick={() => setOnly("")}><X size={14} /></Button></span>}</div>
    {log.error ? <p role="alert" className="workspace-card p-6 text-sm text-destructive">Activity could not load. Check your connection.</p> : log.loading ? <p role="status" className="workspace-card p-6 text-sm text-muted-foreground">Loading activity…</p>
      : view === "faults" ? !broken.length ? <p className="workspace-card flex items-center gap-2 p-6 text-sm text-muted-foreground"><CheckCircle2 size={18} className="workspace-accent" />Nothing broke in this time.</p>
        : <ul className="space-y-3">{broken.map(item => <li key={item.key} data-tone="rose" className="workspace-card flex gap-4 p-5"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[hsl(var(--tone)/.13)] text-[hsl(var(--tone))]"><AlertCircle size={18} /></span><div className="min-w-0 flex-1"><p className="break-words font-semibold">{item.message}</p><p className="mt-1 text-sm text-muted-foreground">{item.page ? `On ${item.page}. ` : ""}{countOf(item.people.length, "person", "people")}, {countOf(item.count, "time")}. Last seen {since(item.last)}{item.count > 1 ? `, first ${since(item.first)}` : ""}.</p><p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">{item.people.slice(0, 5).map(uid => nameButton(uid))}{item.people.length > 5 && <span className="text-muted-foreground">and {item.people.length - 5} more</span>}</p></div></li>)}</ul>
      : !shown.length ? <p className="workspace-card p-10 text-center text-sm text-muted-foreground">{view === "team" ? "Your team hasn't changed anything in this time." : "Nothing matches. Try a longer time or a different search."}</p>
      : <div className="space-y-6">{Object.entries(groupDays(shown)).map(([day, list]) => <section key={day} aria-label={day}><h2 className="mb-2 text-sm font-bold text-muted-foreground">{day}</h2><div className="workspace-card divide-y divide-border">{list.map(visit => { const them = who.get(visit.userId); return <article key={visit.id} className="flex gap-4 px-4 py-3.5 sm:px-5"><Person name={nameOf(visit.userId, visit.userEmail)} photo={them?.photo} here={them?.here} /><div className="min-w-0 flex-1"><div className="flex items-baseline justify-between gap-3"><p className="min-w-0 truncate text-sm">{nameButton(visit.userId, visit.userEmail)}</p><time className="shrink-0 text-xs text-muted-foreground" dateTime={new Date(visit.to).toISOString()}>{time(visit.from) === time(visit.to) ? time(visit.to) : `${time(visit.from)} to ${time(visit.to)}`}</time></div>
        <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1">{visit.lines.map(line => { const [Icon, tone] = LOOK[line.kind], fault = line.event.action === "app.error"; return <li key={line.event.id} data-tone={tone} className={`flex items-start gap-2 text-sm ${fault || view === "team" ? "w-full" : ""}`}><Icon size={15} className="mt-0.5 shrink-0 text-[hsl(var(--tone))]" /><span className="min-w-0 break-words"><span>{line.text[0].toUpperCase()}{line.text.slice(1)}</span>{line.count > 1 && <span className="font-semibold"> {line.count} times</span>}{fault && <span className="block text-xs text-muted-foreground">{line.event.meta?.message ?? "Unknown fault"}{line.event.meta?.page ? ` on ${line.event.meta.page}` : ""}</span>}{view === "team" && visit.lines.length > 1 && <span className="text-xs text-muted-foreground"> at {time(line.at)}</span>}</span></li>; })}</ul></div></article>; })}</div></section>)}</div>}
    {view !== "faults" && stories.length > show ? <Button variant="outline" className="w-full" onClick={() => setShow(show + 40)}>Show more</Button> : full && !log.loading && <Button variant="outline" className="w-full" onClick={() => setSize(size + PAGE)}>Load older activity</Button>}
  </div>;
}
