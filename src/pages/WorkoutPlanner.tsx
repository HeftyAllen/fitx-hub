import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { CalendarDays, Copy, Pencil, Play, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import ConfirmDialog from "@/components/ConfirmDialog";
import AppLayout from "@/components/layout/AppLayout";
import MemberPageHeader from "@/components/member/MemberPageHeader";
import ProPrompt from "@/components/member/ProPrompt";
import AddToPlan from "@/components/training/AddToPlan";
import ExerciseBrowser from "@/components/training/ExerciseBrowser";
import PlanEditor from "@/components/training/PlanEditor";
import ReadyWorkouts from "@/components/training/ReadyWorkouts";
import { useAuth } from "@/contexts/AuthContext";
import { collection, deleteDoc, doc, onSnapshot } from "@/lib/data/firestore";
import { useLocked } from "@/hooks/useLocked";
import { FREE_PLANS, ownPlans, PLANS_FULL } from "@/lib/free-limits";
import { logActivity } from "@/lib/activity";
import { db } from "@/lib/firebase";
import { clearWorkoutDraft, loadWorkoutDraft } from "@/lib/offline/drafts";
import { createPlan, planMinutes, toPlanExercise, type CatalogExercise, type WorkoutPlan } from "@/lib/training";
import { countOf } from "@/lib/units";
import { LibrarySection } from "@/pages/Library";

const TABS = [["plans", "My plans"], ["ready", "Ready-made"], ["exercises", "Exercises"], ["coach", "Coach"]] as const;

function PlanCard({ plan, onStart, onEdit, onCopy, onDelete }: { plan: WorkoutPlan; onStart: () => void; onEdit: () => void; onCopy: () => void; onDelete: () => void }) {
  const names = (plan.exercises ?? []).map(exercise => exercise.name), more = names.length - 4;
  return <div className="glass-card plan-card"><div className="min-w-0 flex-1"><h3>{plan.name}</h3><p>{countOf(names.length, "exercise")}, about {planMinutes(plan.exercises)} min{plan.days?.length ? `. ${plan.days.join(", ")}` : ""}</p></div>
    <button type="button" className="plan-start" disabled={!names.length} onClick={onStart}><Play size={18} fill="currentColor" />Start</button>
    <p className="plan-names">{names.slice(0, 4).join(", ")}{more > 0 ? ` and ${more} more` : ""}</p>
    <div className="plan-tools"><button type="button" onClick={onEdit}><Pencil size={16} />Edit</button><button type="button" onClick={onCopy}><Copy size={16} />Duplicate</button><button type="button" className="is-delete" onClick={onDelete}><Trash2 size={16} />Delete</button></div></div>;
}

export default function WorkoutPlanner() {
  const { user } = useAuth(), navigate = useNavigate(), [params, setParams] = useSearchParams(), tab = TABS.find(([id]) => id === params.get("tab"))?.[0] ?? "plans";
  const [plans, setPlans] = useState<WorkoutPlan[]>([]), [state, setState] = useState<"loading" | "ready" | "failed">("loading"), [again, setAgain] = useState(0), [editing, setEditing] = useState<WorkoutPlan | "new" | null>(null), [deleting, setDeleting] = useState<WorkoutPlan | null>(null), [adding, setAdding] = useState<CatalogExercise | null>(null);
  const [draft, setDraft] = useState(() => user ? loadWorkoutDraft(user.uid) : null), [dropping, setDropping] = useState(false);
  // Anyone who already has more keeps them all. They just can't add another.
  const limited = useLocked("plans"), mine = ownPlans(plans), full = limited && mine >= FREE_PLANS, [stopped, setStopped] = useState(false);
  const fresh = () => full ? setStopped(true) : setEditing("new");
  useEffect(() => {
    if (!user) return;
    setState("loading");
    return onSnapshot(collection(db, "users", user.uid, "workoutPlans"), { includeMetadataChanges: true }, snap => { setPlans(snap.docs.map(item => ({ id: item.id, ...item.data() }) as WorkoutPlan).sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0))); setState("ready"); }, () => setState("failed"));
  }, [user, again]);
  const start = (plan: Pick<WorkoutPlan, "id" | "name" | "exercises">) => navigate("/workout-session", { state: { plan: { id: plan.id, name: plan.name, exercises: plan.exercises } } });
  const copy = async (plan: WorkoutPlan) => { if (!user) return; if (full) { setStopped(true); return; } try { await createPlan(user.uid, { name: `${plan.name} (copy)`, exercises: plan.exercises, ...(plan.days ? { days: plan.days } : {}) }); toast.success("Plan duplicated"); } catch { toast.error("The plan couldn't be duplicated. Try again."); } };
  const remove = async (plan: WorkoutPlan) => { if (!user) return; try { await deleteDoc(doc(db, "users", user.uid, "workoutPlans", plan.id)); void logActivity("plan.delete"); toast.success("Plan deleted"); } catch { toast.error("The plan could not be deleted. Please try again."); } };
  const drop = () => { if (user) clearWorkoutDraft(user.uid); setDraft(null); };

  return <AppLayout><div className="mx-auto max-w-6xl space-y-6 p-4 md:p-7">
    <MemberPageHeader eyebrow="Your training" title="Training" description="Pick a plan and go, or build one that fits your week." actions={<><Link to="/calendar" className="member-action secondary"><CalendarDays size={17} />Calendar</Link><button type="button" className="member-action" onClick={fresh}><Plus size={18} />New plan</button></>} />
    {draft && <section aria-label="Workout in progress" className="plan-resume"><div className="min-w-0"><strong>{draft.plan.name}</strong><p>You left this one unfinished. Your sets are saved.</p></div><div><button type="button" onClick={() => setDropping(true)}>Discard</button><button type="button" className="is-main" onClick={() => navigate("/workout-session")}><Play size={17} fill="currentColor" />Resume workout</button></div></section>}
    <div role="tablist" aria-label="Training sections" className="flex gap-4 sm:gap-6 overflow-x-auto border-b border-border scrollbar-hide">{TABS.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setParams(id === "plans" ? {} : { tab: id }, { replace: true })} className={`-mb-px min-h-12 whitespace-nowrap border-b-2 px-0.5 text-[15px] font-semibold ${tab === id ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>{label}</button>)}</div>
    {tab === "ready" ? <ReadyWorkouts area={params.get("area")} saved={new Set(plans.map(plan => plan.id))} onArea={area => setParams({ tab: "ready", area }, { replace: true })} onStart={start} onFull={full ? () => setStopped(true) : undefined} />
      : tab === "coach" ? <LibrarySection defaultTab="workouts" showTabs={false} />
      : tab === "exercises" ? <ExerciseBrowser onAdd={setAdding} onStart={exercise => start({ id: `quick-${exercise.id}`, name: `${exercise.name[0].toUpperCase()}${exercise.name.slice(1)}`, exercises: [toPlanExercise(exercise)] })} />
      : state === "loading" ? <div role="status" aria-label="Loading your plans" className="grid grid-cols-1 gap-4 md:grid-cols-2">{[1, 2].map(key => <div key={key} className="h-44 animate-pulse rounded-3xl bg-secondary" />)}</div>
      : state === "failed" ? <div role="alert" className="member-card p-8 text-center"><p>Your plans couldn't load. Check your connection.</p><button type="button" className="member-action mt-4" onClick={() => setAgain(value => value + 1)}>Try again</button></div>
      : !plans.length ? <div className="member-card px-6 py-12 text-center"><h2 className="text-xl font-bold">Build your first plan</h2><p className="mx-auto mb-6 mt-2 max-w-sm text-[15px] text-muted-foreground">Choose a few exercises, say how many sets, and Kilojoy walks you through it set by set. Or start one we made for you.</p><div className="flex flex-wrap justify-center gap-2"><button type="button" className="member-action" onClick={() => setParams({ tab: "ready" }, { replace: true })}><Play size={16} fill="currentColor" />Ready-made workouts</button><button type="button" className="member-action secondary" onClick={fresh}><Plus size={18} />New plan</button></div></div>
      : <div className="space-y-4">{limited && <p className="text-sm text-muted-foreground">{mine >= FREE_PLANS ? "You've used" : `You've used ${mine} of`} your {FREE_PLANS} plans on Free. <Link to="/membership?feature=plans" className="font-semibold text-primary underline">Get unlimited</Link></p>}<div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">{plans.map(plan => <PlanCard key={plan.id} plan={plan} onStart={() => start(plan)} onEdit={() => setEditing(plan)} onCopy={() => void copy(plan)} onDelete={() => setDeleting(plan)} />)}</div></div>}
    {editing && <PlanEditor plan={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    {adding && <AddToPlan exercise={adding} plans={plans} onFull={full ? () => { setAdding(null); setStopped(true); } : undefined} onClose={() => setAdding(null)} />}
    {stopped && <ProPrompt feature="plans" {...PLANS_FULL} onClose={() => setStopped(false)} />}
    <ConfirmDialog open={!!deleting} onOpenChange={open => { if (!open) setDeleting(null); }} danger title={`Delete ${deleting?.name ?? "this plan"}?`} description="The plan is removed for good. Workouts you already finished stay in your history." confirm="Delete plan" cancel="Keep it" onConfirm={() => { if (deleting) void remove(deleting); }} />
    <ConfirmDialog open={dropping} onOpenChange={setDropping} danger title={`Discard ${draft?.plan.name ?? "this workout"}?`} description="The sets you logged in this workout are lost. Your plan stays." confirm="Discard workout" cancel="Keep it" onConfirm={drop} />
  </div></AppLayout>;
}
