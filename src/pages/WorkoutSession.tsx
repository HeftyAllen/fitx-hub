import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Minus, NotebookPen, Pause, Play, Plus, RotateCcw, Trophy, Volume2, VolumeX } from "lucide-react";
import { toast } from "sonner";
import ConfirmDialog from "@/components/ConfirmDialog";
import ExerciseGuide, { describeExercise, Steps } from "@/components/training/ExerciseGuide";
import { isDrawn } from "@/lib/extra-exercises";
import LoadArt from "@/components/training/LoadArt";
import ExercisePicture, { useExerciseInfo } from "@/components/training/ExercisePicture";
import WorkoutSummary from "@/components/training/WorkoutSummary";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useSessionMotion } from "@/hooks/useSessionMotion";
import { useSeenTraining } from "@/hooks/useSeenTraining";
import { useUnits } from "@/hooks/useUnits";
import { collection, getDocs, limit, orderBy, query } from "@/lib/data/firestore";
import { db } from "@/lib/firebase";
import { countBy, holdAt, SWITCH, type Hold } from "@/lib/holds";
import { gearFor, helped, loadWords, MOVING, nextWeight } from "@/lib/equipment";
import { clearWorkoutDraft, loadWorkoutDraft, saveWorkoutDraft, type WorkoutDraft } from "@/lib/offline/drafts";
import { queueWorkout } from "@/lib/offline/queue";
import { countOf, kgToLbs, lbsToKg, weightLabel } from "@/lib/units";
import { amount, clock, daysAgo, doneSets, lastTimeFor, lastTimes, planToSession, startFromLast, usesWeight, volumeOf, type LastTime, type PlannedExercise, type SessionExercise, type WorkoutSet } from "@/lib/workout";
import "@/components/training/session.css";

interface WorkoutPlan { id?: string; name: string; exercises: PlannedExercise[] }
const NOBODY = new Map<string, LastTime>(), VOICE = "fitx-voice-coach";
const CHEERS = ["Good set.", "Strong work.", "Nice and controlled.", "That's another one done.", "Keep that form.", "Well lifted."];

function speak(text: string) {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance(text), { rate: 1.05, volume: .9 }));
}
/** Keeps the phone from going dark between sets. Browsers without this simply carry on. */
function useAwake(on: boolean) {
  useEffect(() => {
    if (!on || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | undefined, over = false;
    const hold = () => { if (document.visibilityState === "visible") navigator.wakeLock.request("screen").then(held => { if (over) void held.release(); else lock = held; }, () => {}); };
    hold(); document.addEventListener("visibilitychange", hold);
    return () => { over = true; document.removeEventListener("visibilitychange", hold); void lock?.release(); };
  }, [on]);
}

/** A big number with a step either side. Typing is free until you leave the box, so clearing it never fights back. */
function NumberDial({ label, unit, name, value, next, min, whole, onChange }: { label: string; unit?: string; name: string; value: number; next: (value: number, way: 1 | -1) => number; min: number; whole?: boolean; onChange: (value: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const read = (raw: string) => { const n = Number(raw.replace(",", ".")); return raw.trim() && Number.isFinite(n) ? Math.min(9999, Math.max(min, whole ? Math.round(n) : Math.round(n * 100) / 100)) : null; };
  const move = (way: 1 | -1) => { setText(null); onChange(Math.max(min, next(value, way))); };
  return <div className="session-dial">
    <span className="session-dial-label">{label}{unit && <small>{unit}</small>}</span>
    <div className="session-dial-row">
      <button type="button" aria-label={`Less, ${name}`} disabled={value <= min} onClick={() => move(-1)}><Minus /></button>
      <input aria-label={name} inputMode={whole ? "numeric" : "decimal"} autoComplete="off" enterKeyHint="done" value={text ?? String(value)} onFocus={event => event.target.select()} onBlur={() => setText(null)}
        onChange={event => { setText(event.target.value); const next = read(event.target.value); if (next !== null) onChange(next); }} style={{ ["--digits" as string]: Math.max(2, String(text ?? value).length) }} />
      <button type="button" aria-label={`More, ${name}`} onClick={() => move(1)}><Plus /></button>
    </div>
  </div>;
}

export default function WorkoutSession() {
  const { state } = useLocation(), navigate = useNavigate(), { user } = useAuth();
  // Kept from the first render: finishing clears both, and the page still needs them.
  const [recovered] = useState(() => user ? loadWorkoutDraft(user.uid) : null), [asked] = useState(() => state?.plan as WorkoutPlan | undefined);
  const begun = !!recovered && (recovered.exercises as SessionExercise[]).some(ex => ex.sets?.some(set => set.completed));
  const [pick, setPick] = useState<"saved" | "new" | null>(() => !asked ? "saved" : !recovered ? "new" : recovered.plan.id === asked.id ? "saved" : begun ? null : "new");
  const plan = pick === "saved" ? recovered?.plan as WorkoutPlan | undefined : asked;
  const nothing = pick !== null && !plan?.exercises?.length;
  useEffect(() => { if (nothing) navigate("/workout-planner", { replace: true }); }, [nothing, navigate]);
  if (pick === null) return <div className="member-shell session-gate"><ConfirmDialog open onOpenChange={() => {}} title="You have a workout in progress"
    description={`${recovered!.plan.name} still has ${countOf((recovered!.exercises as SessionExercise[]).reduce((sum, ex) => sum + doneSets(ex).length, 0), "logged set")} that you haven't finished. Starting ${asked!.name} drops it.`}
    confirm={`Start ${asked!.name}`} cancel={`Go back to ${recovered!.plan.name}`} onConfirm={() => setPick("new")} onCancel={() => setPick("saved")} /></div>;
  if (nothing || !user) return null;
  return <Session key={pick} uid={user.uid} plan={plan!} draft={pick === "saved" ? recovered : null} />;
}

function Session({ uid, plan, draft }: { uid: string; plan: WorkoutPlan; draft: WorkoutDraft | null }) {
  const navigate = useNavigate(), units = useUnits(), { motionEnabled } = useSessionMotion(), wide = useMediaQuery("(min-width: 1024px)");
  const [sessionId] = useState(() => draft?.sessionId ?? crypto.randomUUID());
  const [exercises, setExercises] = useState<SessionExercise[]>(() => draft?.exercises.length ? draft.exercises as SessionExercise[] : planToSession(plan.exercises));
  const [at, setAt] = useState(draft?.currentIdx ?? 0), [chosen, setChosen] = useState<number | null>(null), [notes, setNotes] = useState<Record<string, string>>(draft?.setNotes ?? {});
  const [voice, setVoice] = useState(() => { try { return localStorage.getItem(VOICE) !== "off"; } catch { return true; } });
  const [guide, setGuide] = useState(false), [asking, setAsking] = useState(false), [finished, setFinished] = useState(false);

  // Times are measured against the real clock, so a locked phone or a sleeping tab never loses minutes.
  const [startedAt, setStartedAt] = useState(() => Date.now() - (draft?.elapsedSeconds ?? 0) * 1000), [pausedAt, setPausedAt] = useState<number | null>(null), [now, setNow] = useState(Date.now);
  const [rest, setRest] = useState<{ endsAt: number; total: number } | null>(() => draft?.restEndsAt && draft.restEndsAt > Date.now() ? { endsAt: draft.restEndsAt, total: draft.restTotal ?? 60 } : null);
  // A timed set: a moment to get into position, then the seconds themselves.
  const [work, setWork] = useState<Hold | null>(null);
  const time = pausedAt ?? now, elapsed = Math.max(0, Math.floor((time - startedAt) / 1000)), restLeft = rest ? Math.max(0, Math.ceil((rest.endsAt - time) / 1000)) : 0;
  const hold = work && holdAt(work, time);
  useEffect(() => {
    if (pausedAt || finished) return;
    const tick = () => setNow(Date.now()); tick();
    const timer = setInterval(tick, 500); document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, [pausedAt, finished]);
  const resume = () => { const gap = Date.now() - (pausedAt ?? Date.now()); setStartedAt(value => value + gap); setRest(value => value && { ...value, endsAt: value.endsAt + gap }); setWork(value => value && { ...value, startsAt: value.startsAt + gap }); setNow(Date.now()); setPausedAt(null); };
  useAwake(!finished && !pausedAt); useSeenTraining(uid, plan.name || "Workout", !finished);
  const afterRest = useRef(() => {}), byTimer = useRef(-1); let selfStart = false;
  useEffect(() => {
    if (!rest || pausedAt) return;
    if (restLeft === 0) { afterRest.current(); navigator.vibrate?.([180, 90, 180]); if (voice && !selfStart) speak("Rest over."); }
    else if (restLeft <= 3 && voice) speak(String(restLeft));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rest, restLeft, pausedAt, voice]);
  useEffect(() => () => { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); }, []);

  // Weights start from last time. Offline, the plan simply starts empty.
  const { data: past = NOBODY } = useQuery({ queryKey: ["last-times", uid], staleTime: 60_000, retry: false, queryFn: async () => lastTimes((await getDocs(query(collection(db, "users", uid, "workoutLogs"), orderBy("date", "desc"), limit(40)))).docs.map(item => item.data())) });
  const filled = useRef(!!draft);
  useEffect(() => { if (past.size && !filled.current) { filled.current = true; setExercises(list => startFromLast(list, past)); } }, [past]);
  useEffect(() => { if (draft) toast.info("Your workout is where you left it."); }, [draft]);

  const saved = useRef(false), warned = useRef(false);
  useEffect(() => {
    if (saved.current) return;
    try { saveWorkoutDraft(uid, { sessionId, plan, exercises, currentIdx: at, elapsedSeconds: elapsed, setNotes: notes, savedAt: Date.now(), ...(rest && restLeft > 0 ? { restEndsAt: Date.now() + restLeft * 1000, restTotal: rest.total } : {}) }); }
    catch { if (!warned.current) { warned.current = true; toast.error("This device's storage is full, so leaving this page would lose the workout."); } }
  }, [uid, sessionId, plan, exercises, at, elapsed, notes, rest, restLeft]);

  const exercise = exercises[at], next = exercise.sets.findIndex(set => !set.completed), active = chosen !== null && chosen < exercise.sets.length ? chosen : next, set = active >= 0 ? exercise.sets[active] : null;
  const weighted = usesWeight(exercise), last = lastTimeFor(past, exercise.name), kind = gearFor(exercise), gear = weighted && MOVING.has(kind) ? "plate" : kind, timed = !!exercise.timed, sides = timed && !!exercise.sides, before = !!last && !!last.timed === timed ? last : undefined;
  const total = exercises.reduce((sum, ex) => sum + ex.sets.length, 0), done = exercises.reduce((sum, ex) => sum + doneSets(ex).length, 0), allDone = done === total;
  const upcoming = exercises.findIndex((ex, index) => index > at && ex.sets.some(item => !item.completed)), following = upcoming >= 0 ? upcoming : exercises.findIndex(ex => ex.sets.some(item => !item.completed));
  const shown = useCallback((kg: number) => units === "imperial" ? Math.round(kgToLbs(kg) * 10) / 10 : kg, [units]), label = weightLabel(units);
  const saying = (item: { weight: number; reps: number }, withWeight = weighted) => withWeight && item.weight ? `${shown(item.weight)} ${label} × ${item.reps}` : amount(item.reps, timed, sides);
  const info = useExerciseInfo(exercise.photo ?? exercise.name, wide && (exercise.gifUrl ? !exercise.instructions?.length : !!exercise.photo)), steps = exercise.instructions?.length ? exercise.instructions : info.data?.instructions ?? [];

  // Some kit is worth seeing even without a number. Where there's no photo, the drawing takes the photo's place.
  const showLoad = weighted || gear === "band" || MOVING.has(gear), drawn = isDrawn(exercise.name), bigArt = wide && !drawn && !exercise.gifUrl && !info.data?.gifUrl, held = shown((set ?? exercise.sets.at(-1)!).weight), words = loadWords(gear, held, units, exercise.name);
  const art = (weight: number, className = "") => <LoadArt key={at} gear={gear} name={exercise.name} target={exercise.target} bodyPart={exercise.bodyPart} weight={weight} units={units} beat={doneSets(exercise).length} className={className} />;

  const change = (edit: (exercise: SessionExercise) => SessionExercise) => setExercises(list => list.map((item, index) => index === at ? edit(item) : item));
  const editSet = (index: number, values: Partial<WorkoutSet>) => change(ex => ({ ...ex, sets: ex.sets.map((item, i) => i === index ? { ...item, ...values } : item) }));
  const go = (index: number) => { setAt(Math.min(exercises.length - 1, Math.max(0, index))); setChosen(null); setWork(null); window.scrollTo({ top: 0, behavior: motionEnabled ? "smooth" : "auto" }); };
  const lastPress = useRef(0);
  const logSet = () => {
    // A double tap must not log the next set too.
    if (active < 0 || Date.now() - lastPress.current < 700) return;
    lastPress.current = Date.now(); if (!work) byTimer.current = -1;
    change(ex => ({ ...ex, sets: ex.sets.map((item, index, all) => index === active ? { ...item, completed: true } : index > active && !item.completed && !item.weight ? { ...item, weight: all[active].weight } : item) }));
    setChosen(null); setWork(null); navigator.vibrate?.(40);
    if (done + 1 === total) { setRest(null); if (voice) speak("That's every set. Well done."); return; }
    setNow(Date.now()); setRest(exercise.restSeconds > 0 ? { endsAt: Date.now() + exercise.restSeconds * 1000, total: exercise.restSeconds } : null);
    const another = exercise.sets.find((item, index) => index !== active && !item.completed);
    // Without a rest there is nothing to wait for, so the next one follows straight on.
    if (work && another && !exercise.restSeconds) { begin(another); return; }
    if (voice) speak(CHEERS[Math.floor(Math.random() * CHEERS.length)]);
  };
  const begin = (next = set) => { if (!next) return; byTimer.current = at; setRest(null); setNow(Date.now()); setWork({ startsAt: Date.now() + 3000, total: next.reps, ...(sides ? { sides } : {}) }); navigator.vibrate?.(40); if (voice) speak(sides ? "Get ready. Left side first." : "Get ready."); };
  /** Once a timed exercise is under way the next set starts by itself, so nobody has to get up off the floor to press Start. Not for someone ticking sets off by hand. */
  selfStart = timed && byTimer.current === at && active >= 0 && chosen === null && doneSets(exercise).length > 0;
  afterRest.current = () => { setRest(null); if (selfStart) begin(); };
  /** Stopping early keeps the seconds that were really done. */
  const endEarly = () => { if (!work) return; const { phase, held } = holdAt(work, Date.now()); if (phase === "ready" || held < 1) { setWork(null); return; } editSet(active, { reps: held }); logSet(); };
  const finishWork = useRef(logSet); finishWork.current = logSet;
  useEffect(() => {
    if (!work || pausedAt || !hold) return;
    if (hold.phase === "done") { navigator.vibrate?.([180, 90, 180]); finishWork.current(); }
    else if (hold.phase === "switch") { if (hold.left === SWITCH) { navigator.vibrate?.([120, 70, 120]); if (voice) speak("Switch sides."); } }
    else if (hold.phase === "hold" && voice) { if (hold.left <= 3) speak(String(hold.left)); else if (hold.left === work.total) speak(hold.right ? "Right side. Go." : "Go."); }
    // Only the second and the part of the set matter here, not every tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [work, hold?.phase, hold?.right, hold?.left, pausedAt, voice]);
  const submit = (event: FormEvent) => { event.preventDefault(); (document.activeElement as HTMLElement | null)?.blur?.(); if (set?.completed) setChosen(null); else if (work) endEarly(); else if (timed) begin(); else logSet(); };
  const nudge = (by: number) => setRest(value => value && { endsAt: value.endsAt + by * 1000, total: Math.max(1, value.total + by) });
  const toggleVoice = () => { const on = !voice; setVoice(on); if (!on && "speechSynthesis" in window) window.speechSynthesis.cancel(); try { localStorage.setItem(VOICE, on ? "on" : "off"); } catch { /* Only remembered where storage works. */ } };

  const finish = async () => {
    if (saved.current) return;
    saved.current = true;
    try {
      await queueWorkout(uid, sessionId, { dateMs: Date.now(), planId: plan.id || null, planName: plan.name || "Quick workout", exercises: exercises.map(ex => ({ name: ex.name, bodyPart: ex.bodyPart || "unknown", ...(ex.timed ? { timed: true, ...(ex.sides ? { sides: true } : {}) } : {}), sets: doneSets(ex) })), duration: elapsed, totalVolume: volumeOf(exercises), notes });
      try { clearWorkoutDraft(uid); } catch { /* The finished workout is already safe. */ }
      setRest(null); setFinished(true); window.scrollTo({ top: 0 });
      if (!navigator.onLine) toast.success("Workout saved offline. It will sync when you reconnect.");
      if (voice) speak("Workout complete.");
      // A refresh from here must not start the same workout again.
      navigate("/workout-session", { replace: true, state: null });
    } catch { saved.current = false; toast.error("This workout couldn't be saved. Free up space on this device and try again. Nothing is lost yet."); }
  };
  const summary = useMemo(() => exercises.filter(ex => doneSets(ex).length), [exercises]);
  if (finished) return <WorkoutSummary id={plan.id} name={plan.name} seconds={elapsed} exercises={summary} past={past} notes={notes} onDone={() => navigate("/workout-planner")} />;

  const lineup = <nav aria-label="Workout exercises" className="session-lineup">{exercises.map((ex, index) => { const finishedSets = doneSets(ex).length, whole = finishedSets === ex.sets.length;
    return <button key={index} type="button" aria-current={index === at ? "step" : undefined} aria-label={`Go to exercise ${index + 1}: ${ex.name}`} onClick={() => go(index)}><span className={whole ? "is-done" : ""}>{whole ? <Check size={15} strokeWidth={3} /> : index + 1}</span><strong>{ex.name}</strong><small>{finishedSets}/{ex.sets.length}</small></button>; })}</nav>;
  const noteBox = <details key={at} className="session-notes"><summary><NotebookPen size={17} />{notes[exercise.name]?.trim() ? "Your note" : "Add a note"}</summary><label className="sr-only" htmlFor="session-note">How did this exercise feel?</label>
    <textarea id="session-note" rows={3} maxLength={500} value={notes[exercise.name] ?? ""} onChange={event => setNotes(all => ({ ...all, [exercise.name]: event.target.value }))} placeholder="Seat height, grip, how it felt" /></details>;

  return <div className="member-shell session">
    <header className="session-top">
      <button type="button" className="session-icon" aria-label="Save draft and leave workout" onClick={() => navigate("/workout-planner")}><ArrowLeft size={20} /></button>
      <h1>{plan.name || "Workout"}</h1>
      <button type="button" className="session-clock" aria-label="Pause session timer" onClick={() => setPausedAt(Date.now())}><Pause size={14} /><span>{clock(elapsed)}</span></button>
      <button type="button" className="session-icon" aria-pressed={voice} aria-label={voice ? "Turn voice coach off" : "Turn voice coach on"} onClick={toggleVoice}>{voice ? <Volume2 size={19} /> : <VolumeX size={19} />}</button>
      {!allDone && <button type="button" className="session-finish" aria-label="Finish workout" onClick={() => setAsking(true)}>Finish</button>}
      <div className="session-track" role="progressbar" aria-label="Sets completed" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-valuetext={`${done} of ${total} sets`}>
        {exercises.map((ex, index) => <i key={index} className={index === at ? "is-here" : ""} style={{ flexGrow: ex.sets.length }}><b style={{ width: `${doneSets(ex).length / ex.sets.length * 100}%` }} /></i>)}</div>
    </header>

    <main className="session-body">
      {wide && <aside className="session-side" aria-label="How to do it">{bigArt ? <div className="session-picture is-art">{art(held)}</div> : <ExercisePicture name={exercise.name} url={exercise.gifUrl ?? info.data?.gifUrl} photo={exercise.photo} className={`session-picture ${drawn ? "is-art" : ""}`} fallback={drawn ? <LoadArt gear="body" name={exercise.name} target={exercise.target} bodyPart={exercise.bodyPart} weight={0} units={units} /> : undefined} />}
        {steps.length > 0 ? <div className="session-steps"><h2>How to do it</h2><Steps steps={steps} /></div> : <button type="button" className="session-quiet" onClick={() => setGuide(true)} aria-label={`View form guide for ${exercise.name}`}>How to do it</button>}</aside>}

      <section className="session-main" aria-labelledby="exercise-name">
        <div className="session-head">
          {!wide && <button type="button" className="session-thumb" onClick={() => setGuide(true)} aria-label={`View form guide for ${exercise.name}`}><ExercisePicture name={exercise.name} url={exercise.gifUrl} photo={exercise.photo} decorative fallback={<LoadArt gear={drawn ? "body" : gear} name={exercise.name} target={exercise.target} bodyPart={exercise.bodyPart} weight={held} units={units} />} /><span>How to</span></button>}
          <div className="min-w-0 flex-1"><p className="session-place">Exercise {at + 1} of {exercises.length}</p><h2 id="exercise-name" aria-label={exercise.name}>{exercise.name}</h2><p className="session-about">{describeExercise(exercise)}</p></div>
          {exercises.length > 1 && <div className="session-turn"><button type="button" className="session-icon" aria-label="Previous exercise" disabled={at === 0} onClick={() => go(at - 1)}><ChevronLeft size={20} /></button><button type="button" className="session-icon" aria-label="Next exercise" disabled={at === exercises.length - 1} onClick={() => go(at + 1)}><ChevronRight size={20} /></button></div>}
        </div>

        <ol className="session-sets" aria-label="Exercise sets">{exercise.sets.map((item, index) => <li key={index}><button type="button" aria-current={index === active ? "step" : undefined} className={item.completed ? "is-done" : ""} onClick={() => setChosen(index)}
          aria-label={item.completed ? `Edit completed set ${index + 1}` : `Go to set ${index + 1}`}><span>{item.completed ? <Check size={13} strokeWidth={3.5} /> : null}Set {index + 1}</span><strong>{weighted && item.weight ? `${shown(item.weight)} × ${item.reps}` : timed ? amount(item.reps, true) : `${item.reps} reps`}</strong></button></li>)}
          <li><button type="button" className="is-add" aria-label="Add set" disabled={exercise.sets.length >= 20} onClick={() => change(ex => ({ ...ex, sets: [...ex.sets, { weight: ex.sets.at(-1)!.weight, reps: ex.sets.at(-1)!.reps, completed: false }] }))}><Plus size={18} /></button></li></ol>

        <form className="session-stage" onSubmit={submit}>
          <AnimatePresence initial={false}>{rest && <motion.div key="rest" className="session-rest" role="timer" aria-label="Rest timer" initial={{ opacity: 0, height: motionEnabled ? 0 : "auto" }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: motionEnabled ? 0 : "auto" }} transition={{ duration: motionEnabled ? .22 : 0 }}>
            <i aria-hidden="true" style={{ transform: `scaleX(${Math.min(1, restLeft / rest.total)})` }} />
            <div className="session-rest-in"><p><small>{selfStart ? "Rest, then it starts" : "Rest"}</small><strong aria-label="Rest time remaining">{clock(restLeft)}</strong></p>
              <div><button type="button" aria-label="15 seconds less" onClick={() => nudge(-15)}>−15</button><button type="button" aria-label="15 seconds more" onClick={() => nudge(15)}>+15</button><button type="button" className="is-skip" aria-label="Skip rest" onClick={() => afterRest.current()}>Skip</button></div></div>
          </motion.div>}</AnimatePresence>

          {work && hold && <div className={`session-work ${hold.right ? "is-right" : ""} ${hold.phase === "switch" ? "is-switch" : ""}`} role="timer" aria-label="Set timer"><i aria-hidden="true" style={{ transform: `scaleX(${hold.phase === "ready" ? 0 : hold.phase === "switch" ? 1 - hold.left / SWITCH : 1 - hold.left / work.total})` }} />
            <p><small>{hold.phase === "ready" ? "Get ready" : hold.phase === "switch" ? "Switch sides" : "Keep going"}</small><strong aria-label="Time remaining">{hold.phase === "hold" ? clock(hold.left) : hold.left}</strong></p>{art(held, `session-work-art ${hold.right && gear === "body" ? "is-flipped" : ""}`)}
            {work.sides && <div className="session-sides"><span className={hold.right ? "is-done" : "is-on"}>{hold.right && <Check size={14} strokeWidth={3.5} />}Left side</span><span className={hold.right ? "is-on" : ""}>Right side</span></div>}</div>}
          {work ? null : set ? <div className="session-now">
            <p className="session-now-title">{set.completed ? `Changing set ${active + 1}` : `Set ${active + 1} of ${exercise.sets.length}`}{before && !set.completed && <span>Last time, {daysAgo(before.dateMs)}: <b>{saying(before.sets[active] ?? before.sets.at(-1)!)}</b></span>}</p>
            <div className={`session-dials ${weighted ? "has-two" : ""}`} key={`${at}-${active}`}>
              {weighted && <NumberDial label={helped(exercise) ? "Help" : "Weight"} unit={label} name={`Weight for set ${active + 1}`} value={shown(set.weight)} next={(value, way) => nextWeight(gear, value, way, units)} min={0} onChange={value => editSet(active, { weight: units === "imperial" ? lbsToKg(value) : value })} />}
              <NumberDial label={timed ? "Seconds" : "Reps"} unit={sides ? "each side" : undefined} name={`${timed ? "Seconds" : "Reps"} for set ${active + 1}`} value={set.reps} next={(value, way) => timed ? value + way * (value >= 120 ? 30 : 5) : value + way} min={timed ? 5 : 1} whole onChange={value => editSet(active, { reps: value })} />
            </div>
            <div className="session-under">{showLoad ? <p className="session-load">{!bigArt && !(wide && drawn && gear === "body") && art(shown(set.weight))}<span>{words.strong && <strong>{words.strong}</strong>} {words.rest}</span></p> : <span />}<button type="button" className="session-quiet" onClick={() => change(ex => ({ ...ex, trackWeight: !weighted }))}>{weighted ? "No weight" : "Add weight"}</button></div>
          </div> : <div className="session-complete" role="status"><Check strokeWidth={3} /><div><strong>{allDone ? "Every set is done." : "That's this one done."}</strong><p>{countOf(doneSets(exercise).length, "set")}{weighted && volumeOf([exercise]) > 0 ? `, ${Math.round(shown(volumeOf([exercise]))).toLocaleString("en-ZA")} ${label} lifted` : ""}</p></div></div>}

          <div className="session-action">
            {set?.completed ? <><button type="button" className="session-second" onClick={() => { editSet(active, { completed: false }); setChosen(null); }}><RotateCcw size={16} />Not done</button><button type="submit" className="session-primary">Save set {active + 1}</button></>
              : work ? <button type="submit" className="session-second flex-1">{hold?.phase === "ready" ? "Cancel" : "Stop here"}</button>
              : set && timed ? <><button type="button" className="session-second" aria-label={`Complete set ${active + 1}`} onClick={logSet}><Check size={18} strokeWidth={3} />Done it</button><button type="submit" className="session-primary"><Play size={20} fill="currentColor" />Start {sides ? "left side" : amount(set.reps, true)}</button></>
              : set ? <button type="submit" className="session-primary" aria-label={`Complete set ${active + 1}`}><Check size={22} strokeWidth={3} />Log set {active + 1}</button>
              : allDone ? <button type="button" className="session-primary" aria-label="Finish workout" onClick={() => void finish()}><Trophy size={20} />Finish workout</button>
              : <button type="button" className="session-primary" onClick={() => go(following)}><span className="truncate">Next: {exercises[following].name}</span><ChevronRight size={20} /></button>}
          </div>
        </form>

        <div className="session-extras">{exercise.sets.length > 1 && !exercise.sets.at(-1)!.completed && <button type="button" className="session-quiet" aria-label="Remove last set" onClick={() => { setChosen(null); change(ex => ({ ...ex, sets: ex.sets.slice(0, -1) })); }}>Remove set {exercise.sets.length}</button>}
          {!work && doneSets(exercise).length === 0 && <button type="button" className="session-quiet" onClick={() => { const { reps, ...how } = countBy(exercise, !timed); change(ex => ({ ...ex, ...how, sets: ex.sets.map(item => ({ ...item, reps })) })); }}>{timed ? "Count reps instead" : "Use a timer instead"}</button>}
          {!work && timed && doneSets(exercise).length === 0 && <button type="button" className="session-quiet" onClick={() => change(ex => ({ ...ex, sides: !sides }))}>{sides ? "Both sides at once" : "Do left, then right"}</button>}{noteBox}</div>
      </section>

      <aside className="session-side" aria-label="This workout"><h2>This workout</h2>{lineup}<p className="session-tally"><span><strong>{done}</strong> of {total} sets</span>{volumeOf(exercises) > 0 && <span><strong>{Math.round(shown(volumeOf(exercises))).toLocaleString("en-ZA")}</strong> {label} lifted</span>}</p></aside>
    </main>

    <Dialog open={!!pausedAt} onOpenChange={open => { if (!open) resume(); }}><DialogContent className="member-shell !min-h-0 max-w-sm rounded-3xl text-center"><DialogHeader><DialogTitle className="text-center text-xl">Paused</DialogTitle><DialogDescription className="text-center">{rest ? "The clock and your rest are both stopped." : "The clock is stopped."}</DialogDescription></DialogHeader>
      <p className="session-paused">{clock(elapsed)}</p><button type="button" className="session-primary" onClick={resume}><Play size={19} />Resume workout</button>
      <div className="flex justify-center gap-5"><button type="button" className="session-quiet" onClick={() => { setStartedAt(pausedAt ?? Date.now()); toast("Clock back to zero. Your sets are still here."); }}>Restart the clock</button><button type="button" className="session-quiet" onClick={() => navigate("/workout-planner")}>Save and leave</button></div></DialogContent></Dialog>
    <ConfirmDialog open={asking} onOpenChange={setAsking} title="Finish this workout?" confirm="Finish anyway" cancel="Keep going" onConfirm={() => void finish()}
      description={done ? `${countOf(total - done, "set is", "sets are")} still open. Only the ${countOf(done, "set")} you logged will be saved.` : "You haven't logged any sets yet, so this would save an empty workout."} />
    {guide && <ExerciseGuide exercise={exercise} onClose={() => setGuide(false)} />}
  </div>;
}
