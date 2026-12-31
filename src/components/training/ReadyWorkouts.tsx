import { useEffect, useRef, useState } from "react";
import { Bookmark, Check, ChevronRight, Dices, LockKeyhole, Play } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import ProPrompt from "@/components/member/ProPrompt";
import { useLocked } from "@/hooks/useLocked";
import { useOnline } from "@/hooks/useOnline";
import { useSessionMotion } from "@/hooks/useSessionMotion";
import { doc, setDoc, Timestamp } from "@/lib/data/firestore";
import { logActivity } from "@/lib/activity";
import { gearFor, MOVING } from "@/lib/equipment";
import { db } from "@/lib/firebase";
import { AREAS, gearNeeded, LEVELS, readyWorkout, type Level, type ReadyWorkout } from "@/lib/ready-workouts";
import type { Pose } from "@/lib/poses";
import { planMinutes, type PlanExercise } from "@/lib/training";
import { countOf } from "@/lib/units";
import { amount } from "@/lib/workout";
import { BodyArt } from "./BodyArt";
import ExerciseGuide from "./ExerciseGuide";
import { isDrawn } from "@/lib/extra-exercises";
import LoadArt from "./LoadArt";
import "./session.css";

const POSE: Record<string, Pose> = { full: "jump", chest: "pushup", back: "pull", shoulders: "press", arms: "curl", legs: "squat", hamstrings: "nordic", plyo: "boxjump", core: "crunch", cardio: "run", stretch: "reach", home: "lunge" };
/** Heavier on the bar as the level goes up, so the card shows what it feels like. */
const LOAD: Record<Level, Record<string, number>> = { easy: { dumbbell: 6, kettlebell: 8, stack: 20, machine: 20, sled: 40, band: 6 }, medium: { barbell: 60, ez: 25, trap: 85, dumbbell: 16, kettlebell: 16, stack: 40, machine: 40, sled: 100, band: 14 }, hard: { barbell: 120, ez: 40, trap: 165, dumbbell: 32, kettlebell: 28, stack: 60, machine: 80, sled: 180, band: 25 } };

function Card({ workout, saved, locked, onLocked, onFull, onStart, onShow }: { workout: ReadyWorkout; saved: boolean; locked: boolean; onLocked: () => void; onFull?: () => void; onStart: () => void; onShow: (exercise: PlanExercise) => void }) {
  const { user } = useAuth(), online = useOnline(), [busy, setBusy] = useState(false), { level, exercises } = workout, at = LEVELS.findIndex(([id]) => id === level), need = gearNeeded(exercises), first = exercises[0], gear = gearFor(first);
  const save = async () => {
    if (!user) return; if (onFull) { onFull(); return; } setBusy(true);
    // The same workout always has the same place, so saving it twice never makes two.
    try { await setDoc(doc(db, "users", user.uid, "workoutPlans", workout.id), { name: workout.name, exercises, days: [], createdAt: Timestamp.now() }); void logActivity("plan.create"); toast.success(`${workout.name} is in your plans`); }
    catch { toast.error("That couldn't be saved. Check your connection and try again."); } finally { setBusy(false); }
  };
  return <article aria-label={workout.name} data-level={level} className="ready-card">
    <div className="ready-art"><LoadArt equipment={first.equipment} name={first.name} target={first.target} bodyPart={first.bodyPart} gear={isDrawn(first.name) ? "body" : gear} weight={MOVING.has(gear) ? 0 : LOAD[level][gear] ?? 0} units="metric" /></div>
    <div className="ready-body">
      <p className="ready-level"><span aria-hidden="true">{LEVELS.map(([id], index) => <i key={id} className={index <= at ? "is-on" : ""} />)}</span>{LEVELS[at][1]}</p>
      <h3>{workout.name}</h3><p className="ready-line">{workout.line}</p>
      <p className="ready-facts"><strong>{countOf(exercises.length, "exercise")}</strong><strong>{planMinutes(exercises)} min</strong></p>
      <ul>{exercises.map(exercise => <li key={exercise.name}><button type="button" onClick={() => onShow(exercise)}><span>{exercise.name}</span><b>{exercise.sets > 1 && `${exercise.sets} × `}{exercise.timed ? amount(exercise.reps, true, exercise.sides) : exercise.reps}</b><ChevronRight size={15} aria-hidden="true" /></button></li>)}</ul>
      <p className="ready-need">{need.length ? `You need: ${need.join(", ")}` : "You need: nothing but some floor"}</p>
      {locked ? <div className="ready-do"><button type="button" className="ready-save flex-1 justify-center" onClick={onLocked} aria-label={`Unlock ${workout.name}`}><LockKeyhole size={17} />Unlock</button></div> : <div className="ready-do"><button type="button" className="plan-start" onClick={onStart} aria-label={`Start ${workout.name}`}><Play size={18} fill="currentColor" />Start</button>
        <button type="button" className="ready-save" disabled={saved || busy || !online} onClick={() => void save()} aria-label={saved ? `${workout.name} is in your plans` : `Save ${workout.name} to my plans`}>{saved ? <Check size={18} strokeWidth={3} /> : <Bookmark size={18} />}{saved ? "Saved" : "Save"}</button></div>}
    </div></article>;
}

/** Workouts to start with one tap: pick a body part, then how hard. */
export default function ReadyWorkouts({ area: wanted, saved, onArea, onFull, onStart }: { onFull?: () => void; area?: string | null; saved: Set<string>; onArea: (area: string) => void; onStart: (workout: ReadyWorkout) => void }) {
  const area = AREAS.find(item => item.id === wanted) ?? AREAS[0], { motionEnabled } = useSessionMotion(), [open, setOpen] = useState<PlanExercise | null>(null), limited = useLocked("ready"), [asking, setAsking] = useState(false);
  const surprise = () => { const others = AREAS.filter(item => item.id !== area.id); onArea(others[Math.floor(Math.random() * others.length)].id); };
  // On a phone the row slides, so the chosen one has to be brought into view.
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => { const box = row.current, on = box?.querySelector<HTMLElement>("[aria-checked=true]"); if (box && on) box.scrollTo?.({ left: on.offsetLeft - box.offsetLeft - box.clientWidth / 2 + on.clientWidth / 2, behavior: motionEnabled ? "smooth" : "auto" }); }, [area.id, motionEnabled]);
  return <section aria-label="Ready-made workouts" className="space-y-6">
    <div ref={row} role="radiogroup" aria-label="What do you want to train?" className="ready-areas">{AREAS.map(item => { const on = item.id === area.id; return <button key={item.id} type="button" role="radio" aria-checked={on} onClick={() => onArea(item.id)}>
      <svg viewBox="74 0 172 122" aria-hidden="true"><BodyArt pose={POSE[item.id]} still={!on || !motionEnabled} /></svg>{item.name}</button>; })}</div>
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-2xl font-bold tracking-tight">{area.name}</h2><button type="button" className="member-action secondary" onClick={surprise}><Dices size={17} />Pick for me</button></div>
    <div className="grid grid-cols-1 items-stretch gap-5 md:grid-cols-2 xl:grid-cols-3">{LEVELS.map(([level]) => { const workout = readyWorkout(`ready-${area.id}-${level}`)!; return <Card key={workout.id} workout={workout} saved={saved.has(workout.id)} locked={limited && level !== "easy" && !saved.has(workout.id)} onLocked={() => setAsking(true)} onFull={onFull} onStart={() => onStart(workout)} onShow={setOpen} />; })}</div>
    <p className="text-sm text-muted-foreground">Warm up for five minutes first, and stop if something hurts. Every set you log is saved to your history, even without a signal.</p>
    {asking && <ProPrompt feature="ready" title="Ready for something harder?" text="The easy workouts are free for every part of the body. The medium and hard ones come with a paid plan." onClose={() => setAsking(false)} />}
    {open && <ExerciseGuide exercise={open} onClose={() => setOpen(null)} />}
  </section>;
}
