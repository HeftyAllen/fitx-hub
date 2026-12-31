import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { Dumbbell, Eye, EyeOff, Pencil, Plus, Search, Trash2, UtensilsCrossed, X } from "lucide-react";
import { toast } from "sonner";
import AdminHeader from "@/components/admin/AdminHeader";
import AdminTabs from "@/components/admin/AdminTabs";
import CoachRecipes from "@/components/admin/CoachRecipes";
import ConfirmDialog from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { useAdmin } from "@/hooks/useAdmin";
import { useOnline } from "@/hooks/useOnline";
import { teamError } from "@/hooks/useRows";
import { logActivity } from "@/lib/activity";
import { asOurs, coachRecipes } from "@/lib/coach-recipes";
import { collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, setDoc, usingPostgres } from "@/lib/data/firestore";
import { exerciseNames, partOf, PARTS, suggestExercises, tidy, workFirst } from "@/lib/exercise-finder";
import { db } from "@/lib/firebase";
import { dayText, exerciseItem, type LibraryDay, type LibraryItem, type LibraryPlan } from "@/lib/library-plans";
import { findOurRecipes } from "@/lib/our-recipes";
import { countOf } from "@/lib/units";

type Kind = "workouts" | "mealPlans";
type Tab = Kind | "recipes";
const TABS: [Tab, string][] = [["workouts", "Workout plans"], ["mealPlans", "Meal plans"], ...(usingPostgres ? [["recipes", "Recipes"] as [Tab, string]] : [])];
const DIETS = [["", "Any diet"], ["high protein", "High protein"], ["vegetarian", "Vegetarian"], ["vegan", "Vegan"], ["low carb", "Low carb"], ["keto", "Keto"], ["gluten free", "Gluten free"], ["dairy free", "Dairy free"]];
const WORDS = { workouts: { one: "workout plan", item: "exercise", icon: Dumbbell, day: "Push day", hint: "Beginner strength, 3 days a week" }, mealPlans: { one: "meal plan", item: "meal", icon: UtensilsCrossed, day: "High protein day", hint: "A week of easy dinners" } } as const;
const field = "h-11 rounded-xl border border-border bg-background px-3 text-sm";

export default function AdminContent() {
  const [params, setParams] = useSearchParams(), asked = params.get("tab") as Tab, tab = TABS.some(([id]) => id === asked) ? asked : "workouts";
  return <div className="space-y-6">
    <AdminHeader title="Plan studio">{tab === "recipes" ? "Share what you cook with the people you coach, or with everyone." : "Plans here go to every member with the coach library. To plan for one person, open their own page."}</AdminHeader>
    <AdminTabs label="Plan studio" tabs={TABS} value={tab} onChange={value => setParams(value === "workouts" ? {} : { tab: value }, { replace: true })} />
    {tab === "recipes" ? <CoachRecipes /> : <Plans key={tab} kind={tab} />}
  </div>;
}

function Plans({ kind }: { kind: Kind }) {
  const { user } = useAuth(), { canPerform, canManageSystem } = useAdmin(), online = useOnline(), words = WORDS[kind], Icon = words.icon, may = online && canPerform("publish-content");
  const [plans, setPlans] = useState<LibraryPlan[] | null>(null), [failed, setFailed] = useState(false), [editing, setEditing] = useState<LibraryPlan | "new" | null>(null), [removing, setRemoving] = useState<LibraryPlan | null>(null);
  useEffect(() => onSnapshot(query(collection(db, `library_${kind}`), orderBy("createdAt", "desc")), snap => { setPlans(snap.docs.map(item => ({ ...(item.data() as Omit<LibraryPlan, "id">), id: item.id }))); setFailed(false); }, () => setFailed(true)), [kind]);
  const owns = (plan: LibraryPlan) => canManageSystem || plan.createdBy === user?.uid;
  const toggle = async (plan: LibraryPlan) => { const status = plan.status === "published" ? "draft" : "published";
    try { await setDoc(doc(db, `library_${kind}`, plan.id), { status, publishedAt: serverTimestamp() }, { merge: true }); if (status === "published") logActivity("library.plan.publish", { id: plan.id, type: kind, title: plan.title }); toast.success(status === "published" ? "Members can see it now" : "Hidden from members"); }
    catch (error) { toast.error(teamError(error, "That did not save. Check your connection and try again.")); } };
  const remove = async (plan: LibraryPlan) => { try { await deleteDoc(doc(db, `library_${kind}`, plan.id)); logActivity("library.plan.delete", { id: plan.id, type: kind, title: plan.title }); toast.success("Plan deleted"); } catch (error) { toast.error(teamError(error, "The plan could not be deleted. Check your connection and try again.")); } };
  if (editing) return <Builder kind={kind} plan={editing === "new" ? null : editing} onClose={() => setEditing(null)} />;
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted-foreground">{plans ? plans.length ? `${countOf(plans.length, words.one)}, ${plans.filter(plan => plan.status === "published").length} visible to members` : "" : "Loading…"}</p>{(plans?.length ?? 0) > 0 && <Button className="workspace-button gap-2" disabled={!may} onClick={() => setEditing("new")}><Plus size={16} />New {words.one}</Button>}</div>
    {failed && <p role="alert" className="text-sm text-destructive">The plans could not load. Check your connection.</p>}
    {plans?.length === 0 && <div className="workspace-card px-6 py-12 text-center"><Icon size={30} className="mx-auto workspace-accent" /><p className="mt-3 text-lg font-bold">Build your first {words.one}</p><p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{kind === "workouts" ? "Pick exercises for each day. Members add the plan to their own training and start it from there." : "Pick meals for each day. Members add the plan to their own account."}</p><Button className="workspace-button mt-5 gap-2" disabled={!may} onClick={() => setEditing("new")}><Plus size={16} />New {words.one}</Button></div>}
    {!!plans?.length && <ul className="workspace-card divide-y divide-border">{plans.map(plan => <li key={plan.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4 sm:px-5">
      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${plan.status === "published" ? "bg-[hsl(var(--workspace)/.12)] workspace-accent" : "bg-secondary text-muted-foreground"}`}><Icon size={19} /></span>
      <div className="min-w-0 flex-1 basis-52"><p className="break-words font-bold">{plan.title}</p><p className="mt-0.5 text-[13px] text-muted-foreground">{countOf(plan.days?.length ?? 0, "day")}. {plan.status === "published" ? "Members can see it." : "Draft, only the team can see it."}{plan.createdBy === user?.uid && canManageSystem ? " Made by you." : ""}</p>{plan.description && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{plan.description}</p>}</div>
      {owns(plan) && <div className="flex items-center gap-1"><Button size="sm" variant="outline" className="gap-1.5" disabled={!may} onClick={() => void toggle(plan)}>{plan.status === "published" ? <><EyeOff size={15} />Hide</> : <><Eye size={15} />Publish</>}</Button>{plan.plan && <Button size="icon" variant="ghost" aria-label={`Edit ${plan.title}`} disabled={!may} onClick={() => setEditing(plan)}><Pencil size={16} /></Button>}<Button size="icon" variant="ghost" aria-label={`Delete ${plan.title}`} disabled={!may} onClick={() => setRemoving(plan)}><Trash2 size={16} /></Button></div>}</li>)}</ul>}
    <ConfirmDialog open={!!removing} onOpenChange={open => { if (!open) setRemoving(null); }} title={`Delete “${removing?.title}”?`} description="It leaves the coach library for good. Members who already added it keep their copy." confirm="Delete plan" danger onConfirm={() => { if (removing) void remove(removing); }} />
  </div>;
}

/** Something to add, and how it goes into the plan. */
interface Choice { key: string; name: string; note: string; item: LibraryItem }
const capital = (name: string) => name[0].toUpperCase() + name.slice(1);
function useChoices(kind: Kind, typed: string, filter: string): Choice[] {
  const { data: names } = useQuery({ queryKey: ["exercise-names"], queryFn: exerciseNames, staleTime: Infinity, gcTime: Infinity, retry: 1, enabled: kind === "workouts" });
  const { data: own } = useQuery({ queryKey: ["my-recipes"], queryFn: () => coachRecipes.list(true), enabled: usingPostgres && kind === "mealPlans", staleTime: 6e4, retry: 1 });
  return useMemo(() => {
    const text = typed.trim(), as = (item: LibraryItem): Choice => ({ key: item.name, name: item.name, note: [item.exercise?.target ?? item.meta, item.exercise?.equipment].filter(Boolean).join(", "), item });
    let list: Choice[];
    if (kind === "workouts") {
      const part = partOf(filter), fits = (row: { name: string; part: string; target: string }) => !part || part.fits({ name: row.name, bodyPart: row.part, target: row.target }) && (part.id !== "stretch" || /stretch/i.test(row.name));
      const rows = text ? suggestExercises(text, names, 60).filter(fits) : workFirst((names?.rows ?? []).filter(row => fits(row.item)).sort((a, b) => a.after - b.after).slice(0, 60).map(row => row.item));
      list = rows.slice(0, 30).map(row => as(exerciseItem(capital(tidy(row.name)), row.part, row.target, row.gear)));
    } else list = findOurRecipes(text, { diet: filter }, (own ?? []).filter(recipe => recipe.mine).map(asOurs)).slice(0, 30).map(recipe => as({ name: recipe.title, meta: `${recipe.per[0]} kcal, ${Math.round(recipe.per[1])} g protein` }));
    if (text.length > 1 && !list.some(row => row.name.toLowerCase() === text.toLowerCase())) list.push({ key: `own ${text}`, name: capital(text), note: "Add it as you typed it", item: kind === "workouts" ? exerciseItem(capital(text), partOf(filter)?.ask[1][0] ?? "general", "", "body weight") : { name: capital(text) } });
    return list;
  }, [kind, typed, filter, names, own]);
}

function Builder({ kind, plan, onClose }: { kind: Kind; plan: LibraryPlan | null; onClose: () => void }) {
  const { user } = useAuth(), { canPerform } = useAdmin(), online = useOnline(), words = WORDS[kind], Icon = words.icon;
  const [title, setTitle] = useState(plan?.title ?? ""), [about, setAbout] = useState(plan?.description ?? ""), [days, setDays] = useState<LibraryDay[]>(plan?.plan ?? [{ title: "", items: [] }]), [at, setAt] = useState(0), [typed, setTyped] = useState(""), [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [leaving, setLeaving] = useState(false), [dirty, setDirty] = useState(false);
  const choices = useChoices(kind, typed, filter), day = days[at];
  const change = (next: Partial<LibraryDay>) => { setDirty(true); setDays(list => list.map((item, i) => i === at ? { ...item, ...next } : item)); };
  const amounts = (index: number, next: { sets?: number; reps?: number }) => change({ items: day.items.map((item, i) => i === index && item.exercise ? { ...item, exercise: { ...item.exercise, ...next } } : item) });
  const save = async (status: "draft" | "published") => {
    if (!online || !canPerform("publish-content")) return setError("You're offline, or your role can't save plans.");
    if (!title.trim()) return setError("Give the plan a name first.");
    const full = days.filter(item => item.items.length || item.title.trim()); if (!full.some(item => item.items.length)) return setError(`Add at least one ${words.item}.`);
    setBusy(true); setError(""); const id = plan?.id ?? `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    try {
      await setDoc(doc(db, `library_${kind}`, id), { title: title.trim(), description: about.trim() || null, days: full.map(dayText), plan: full, status, ...(plan ? { updatedAt: serverTimestamp() } : { imageUrl: null, source: "fitx", createdAt: serverTimestamp(), createdBy: user?.uid ?? null }) }, { merge: true });
      if (!plan) logActivity("library.plan.create", { id, type: kind, title: title.trim() }); if (status === "published" && plan?.status !== "published") logActivity("library.plan.publish", { id, type: kind, title: title.trim() });
      toast.success(status === "published" ? "Members can see your plan now" : "Draft saved"); onClose();
    } catch (problem) { setError(teamError(problem, "The plan could not be saved. Check your connection and try again.")); } finally { setBusy(false); }
  };
  return <div className="space-y-5">
    <div className="flex items-center justify-between gap-3"><h2 className="text-xl font-bold">{plan ? `Edit ${words.one}` : `New ${words.one}`}</h2><Button variant="ghost" className="gap-2" onClick={() => dirty ? setLeaving(true) : onClose()}><X size={16} />Close</Button></div>
    <div className="workspace-card grid gap-4 p-5 md:grid-cols-2 md:p-6"><label className="text-sm font-semibold">Name<Input className="mt-1.5 h-11" value={title} maxLength={120} placeholder={words.hint} onChange={event => { setTitle(event.target.value); setDirty(true); }} /></label><label className="text-sm font-semibold">Who it is for<Input className="mt-1.5 h-11" value={about ?? ""} maxLength={600} placeholder="People new to the gym" onChange={event => { setAbout(event.target.value); setDirty(true); }} /></label></div>
    <div role="tablist" aria-label="Days" className="flex flex-wrap items-center gap-2">{days.map((item, i) => <button key={i} role="tab" aria-selected={at === i} onClick={() => setAt(i)} className={`min-h-10 rounded-xl border px-4 text-sm font-semibold ${at === i ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground"}`}>Day {i + 1}{item.items.length ? <span className="ml-1.5 opacity-70">{item.items.length}</span> : null}</button>)}
      {days.length < 14 && <Button variant="ghost" className="gap-1.5" onClick={() => { setDays(list => [...list, { title: "", items: [] }]); setAt(days.length); setDirty(true); }}><Plus size={15} />Add a day</Button>}</div>
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
      <section aria-label={`Day ${at + 1}`} className="workspace-card p-5"><div className="flex items-end gap-2"><label className="min-w-0 flex-1 text-sm font-semibold">Name of day {at + 1}<Input className="mt-1.5 h-11" value={day.title} maxLength={80} placeholder={words.day} onChange={event => change({ title: event.target.value })} /></label>{days.length > 1 && <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={`Remove day ${at + 1}`} onClick={() => { setDays(list => list.filter((_, i) => i !== at)); setAt(Math.max(0, at - 1)); setDirty(true); }}><Trash2 size={16} /></Button>}</div>
        {!day.items.length ? <p className="mt-4 rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">Nothing in this day yet. Add {words.item}s from the list.</p>
          : <ol className="mt-4 divide-y divide-border">{day.items.map((item, i) => <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3"><span className="min-w-0 flex-1 basis-40"><span className="block break-words text-[15px] font-semibold leading-snug">{item.name}</span>{(item.exercise?.target || item.meta) && <span className="block text-[13px] text-muted-foreground">{item.exercise?.target || item.meta}</span>}</span>
            {item.exercise && <span className="flex items-center gap-1.5 text-sm text-muted-foreground"><Input type="number" min={1} max={10} aria-label={`Sets of ${item.name}`} className="h-10 w-14 px-1 text-center text-foreground" value={item.exercise.sets} onChange={event => amounts(i, { sets: Math.min(10, Math.max(1, Number(event.target.value) || 1)) })} />×<Input type="number" min={1} max={300} aria-label={`${item.exercise.timed ? "Seconds" : "Reps"} of ${item.name}`} className="h-10 w-16 px-1 text-center text-foreground" value={item.exercise.reps} onChange={event => amounts(i, { reps: Math.min(300, Math.max(1, Number(event.target.value) || 1)) })} />{item.exercise.timed ? "sec" : "reps"}</span>}
            <Button size="icon" variant="ghost" aria-label={`Remove ${item.name}`} onClick={() => change({ items: day.items.filter((_, j) => j !== i) })}><X size={16} /></Button></li>)}</ol>}</section>
      <section aria-label={`Add ${words.item}s`} className="workspace-card overflow-hidden"><div className="flex flex-wrap gap-2 p-4"><div className="relative min-w-0 flex-1 basis-48"><Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><Input className="h-11 pl-9" aria-label={`Find ${words.item}s`} value={typed} placeholder={kind === "workouts" ? "Find an exercise" : "Find a recipe"} onChange={event => setTyped(event.target.value)} /></div>
          <select aria-label={kind === "workouts" ? "Muscle" : "Diet"} className={field} value={filter} onChange={event => setFilter(event.target.value)}>{kind === "workouts" ? [<option key="" value="">All muscles</option>, ...PARTS.map(part => <option key={part.id} value={part.id}>{part.label}</option>)] : DIETS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></div>
        <ul className="max-h-[420px] divide-y divide-border overflow-y-auto border-t border-border">{choices.map(choice => <li key={choice.key}><button type="button" aria-label={`Add ${choice.name}`} onClick={() => change({ items: [...day.items, choice.item] })} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-secondary/60"><Icon size={16} className="shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1"><span className="block text-sm font-semibold leading-snug">{choice.name}</span>{choice.note && <span className="block text-[13px] text-muted-foreground">{choice.note}</span>}</span><Plus size={17} className="shrink-0 workspace-accent" /></button></li>)}{!choices.length && <li className="px-4 py-8 text-center text-sm text-muted-foreground">Nothing here yet. Try another word.</li>}</ul></section>
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" disabled={!online || busy} onClick={() => void save("draft")}>Save as draft</Button><Button className="workspace-button" disabled={!online || busy} onClick={() => void save("published")}>{busy ? "Saving…" : "Publish to members"}</Button></div>
    <ConfirmDialog open={leaving} onOpenChange={setLeaving} title="Close without saving?" description="What you changed here is lost." confirm="Close" cancel="Keep editing" danger onConfirm={onClose} />
  </div>;
}
