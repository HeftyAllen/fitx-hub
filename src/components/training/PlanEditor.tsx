import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { logActivity } from "@/lib/activity";
import { withTiming } from "@/lib/holds";
import { countOf } from "@/lib/units";
import SuggestInput from "@/components/member/SuggestInput";
import { exerciseNames, suggestExercises, tidy } from "@/lib/exercise-finder";
import { OWN_MUSCLES, ownMuscle, createPlan, DAYS, EQUIPMENT, gearId, scheduleInCalendar, toPlanExercise, updatePlan, type PlanExercise, type WorkoutPlan } from "@/lib/training";
import ExerciseBrowser from "./ExerciseBrowser";
import ExercisePicture from "./ExercisePicture";
import CountBy from "./CountBy";
import NumberBox from "./NumberBox";

const field = "w-full rounded-2xl border border-border bg-secondary px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-primary/50";
function OwnExercise({ onAdd }: { onAdd: (exercise: PlanExercise) => void }) {
  const [name, setName] = useState(""), [muscle, setMuscle] = useState("Chest"), [gear, setGear] = useState("body weight"), { data: names } = useQuery({ queryKey: ["exercise-names"], queryFn: exerciseNames, staleTime: Infinity, gcTime: Infinity, retry: 1 });
  const [, bodyPart, target] = OWN_MUSCLES.find(row => row[0] === muscle)!, options = suggestExercises(name, names, 5).filter(row => row.name !== name.trim().toLowerCase()).map(row => ({ id: row.name, label: tidy(row.name), note: [row.target, row.gear].join(", "), pick: () => { setName(row.name[0].toUpperCase() + row.name.slice(1)); setMuscle(ownMuscle({ bodyPart: row.part, target: row.target })); if (EQUIPMENT.some(([id]) => id === gearId(row.gear))) setGear(gearId(row.gear)); } }));
  return <form className="space-y-3" onSubmit={event => { event.preventDefault(); event.stopPropagation(); if (name.trim()) onAdd(toPlanExercise({ id: `custom-${Date.now()}`, name: name.trim(), bodyPart, target, equipment: gear })); }}>
    <div className="space-y-1.5 text-sm font-medium"><span aria-hidden="true">Exercise name</span><SuggestInput inline label="Exercise name" className={field} value={name} maxLength={80} required autoFocus onChange={setName} options={options} placeholder="Sled push" /></div>
    <div className="grid grid-cols-2 gap-3"><label className="space-y-1.5 text-sm font-medium">Muscle<select className={field} value={muscle} onChange={event => setMuscle(event.target.value)}>{OWN_MUSCLES.map(([label]) => <option key={label}>{label}</option>)}</select></label>
      <label className="space-y-1.5 text-sm font-medium">Equipment<select className={field} value={gear} onChange={event => setGear(event.target.value)}>{EQUIPMENT.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label></div>
    <button type="submit" className="member-action w-full">Add exercise</button></form>;
}

export default function PlanEditor({ plan, onClose }: { plan: WorkoutPlan | null; onClose: () => void }) {
  const { user } = useAuth(), access = useFeatureAccess().getAccess("calendar"), calendar = access.state === "allowed" && !access.loading && !access.error;
  const [name, setName] = useState(plan?.name ?? ""), [exercises, setExercises] = useState<PlanExercise[]>(() => (plan?.exercises ?? []).map(withTiming)), [days, setDays] = useState<string[]>(plan?.days ?? []), [book, setBook] = useState(false), [weeks, setWeeks] = useState(4);
  const [adding, setAdding] = useState<"list" | "own" | null>(plan ? null : "list"), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const add = (exercise: PlanExercise) => { setExercises(list => [...list, exercise]); setError(""); toast.success(`${exercise.name[0].toUpperCase()}${exercise.name.slice(1)} added`); };
  const edit = (index: number, change: Partial<PlanExercise>) => setExercises(list => list.map((item, i) => i === index ? { ...item, ...change } : item));
  const move = (index: number, by: number) => setExercises(list => { const next = [...list], [item] = next.splice(index, 1); next.splice(index + by, 0, item); return next; });
  const save = async () => {
    if (!user) return;
    if (!name.trim()) return setError("Give your plan a name."); if (!exercises.length) return setError("Add at least one exercise."); if (book && !days.length) return setError("Choose the days to put in your calendar.");
    setBusy(true); setError("");
    const values = { name: name.trim(), exercises, days: DAYS.filter(day => days.includes(day)) };
    let id = plan?.id;
    try { if (id) await updatePlan(user.uid, id, values); else { id = await createPlan(user.uid, values); void logActivity("plan.create"); } }
    catch { setBusy(false); return setError("Your plan couldn't be saved. Check your connection and try again."); }
    let booked = 0;
    if (book && calendar) try { booked = await scheduleInCalendar(user.uid, id, values.name, values.days, weeks); } catch { toast.error("The plan is saved, but the calendar couldn't be updated."); }
    toast.success(booked ? `Plan saved, and ${countOf(booked, "session")} added to your calendar` : "Plan saved"); onClose();
  };
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}><DialogContent onInteractOutside={event => event.preventDefault()} className="member-shell !min-h-0 flex h-[100svh] max-h-[100svh] max-w-2xl flex-col gap-0 overflow-hidden p-0 sm:h-auto sm:max-h-[92svh] sm:rounded-3xl">
    <DialogHeader className="border-b border-border px-5 py-4 text-left sm:px-7"><DialogTitle className="text-xl">{plan ? "Edit plan" : "New plan"}</DialogTitle><DialogDescription className="sr-only">Name it, add exercises and pick your days.</DialogDescription></DialogHeader>
    <div className="min-h-0 flex-1 space-y-7 overflow-y-auto px-5 py-5 sm:px-7">
      <label className="block space-y-1.5 text-sm font-medium">Plan name<input className={field} value={name} maxLength={80} onChange={event => setName(event.target.value)} placeholder="Push day" /></label>
      <section><h3 className="mb-3 text-base font-bold">Exercises{exercises.length > 0 && <span className="ml-2 font-normal text-muted-foreground">{exercises.length}</span>}</h3>
        {exercises.length > 0 && <ol className="plan-rows">{exercises.map((exercise, index) => <li key={index}>
          <ExercisePicture name={exercise.name} url={exercise.gifUrl} photo={exercise.photo} decorative className="h-14 w-14 rounded-2xl" />
          <strong>{exercise.name}</strong>
          <span className="plan-row-tools"><button type="button" aria-label={`Move ${exercise.name} up`} disabled={!index} onClick={() => move(index, -1)}><ArrowUp size={17} /></button><button type="button" aria-label={`Move ${exercise.name} down`} disabled={index === exercises.length - 1} onClick={() => move(index, 1)}><ArrowDown size={17} /></button><button type="button" aria-label={`Remove ${exercise.name}`} onClick={() => setExercises(list => list.filter((_, i) => i !== index))}><Trash2 size={17} /></button></span>
          <CountBy exercise={exercise} name={exercise.name} onChange={change => edit(index, change)} />
          <span className="plan-row-numbers"><NumberBox label={`Sets for ${exercise.name}`} value={exercise.sets} min={1} max={20} onChange={sets => edit(index, { sets })} /><NumberBox label={`${exercise.timed ? "Seconds" : "Reps"} for ${exercise.name}`} value={exercise.reps} min={1} max={exercise.timed ? 3600 : 500} onChange={reps => edit(index, { reps })} /><NumberBox label={`Rest (sec) for ${exercise.name}`} value={exercise.restSeconds} min={0} max={900} onChange={restSeconds => edit(index, { restSeconds })} /></span></li>)}</ol>}
        {adding ? <div className="mt-4 rounded-3xl bg-secondary/40 p-4"><div className="mb-3 flex items-center justify-between gap-3"><h4 className="text-[15px] font-bold">{adding === "own" ? "Your own exercise" : "Pick an exercise"}</h4><button type="button" className="member-icon-button" aria-label="Close exercise list" onClick={() => setAdding(null)}><X size={18} /></button></div>
          {adding === "own" ? <OwnExercise onAdd={exercise => { add(exercise); setAdding(null); }} /> : <ExerciseBrowser small onAdd={exercise => add(toPlanExercise(exercise))} />}</div>
          : <div className="mt-4 flex flex-wrap gap-2"><button type="button" className="member-action" onClick={() => setAdding("list")}><Plus size={17} />Add exercise</button><button type="button" className="member-action secondary" onClick={() => setAdding("own")}>Write my own</button></div>}</section>
      <section><h3 className="text-base font-bold">Training days</h3><p className="mb-3 mt-1 text-sm text-muted-foreground">Optional. Pick the days you want to do this one.</p>
        <div className="grid grid-cols-7 gap-1.5">{DAYS.map(day => <button key={day} type="button" aria-pressed={days.includes(day)} onClick={() => setDays(list => list.includes(day) ? list.filter(item => item !== day) : [...list, day])} className={`h-11 rounded-xl text-sm font-semibold transition-colors ${days.includes(day) ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"}`}>{day}</button>)}</div>
        {calendar && days.length > 0 && <label className="mt-4 flex items-center gap-3 text-[15px]"><input type="checkbox" className="h-5 w-5 accent-[hsl(var(--primary))]" checked={book} onChange={event => setBook(event.target.checked)} />Put it in my calendar</label>}
        {calendar && book && days.length > 0 && <div className="mt-3 flex items-center gap-3 text-[15px]">For the next<div className="w-20"><NumberBox label="Weeks" showLabel={false} value={weeks} min={1} max={12} onChange={setWeeks} /></div>weeks</div>}</section>
    </div>
    <div className="border-t border-border px-5 py-4 sm:px-7">{error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}<div className="flex gap-2"><button type="button" className="member-action secondary" disabled={busy} onClick={onClose}>Cancel</button><button type="button" className="member-action flex-1" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save plan"}</button></div></div>
  </DialogContent></Dialog>;
}
