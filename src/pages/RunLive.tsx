import { useMemo, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, Flag, Lock, MapPinOff, Pause, Play, Satellite, Send, Volume2, VolumeX } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";
import ConfirmDialog from "@/components/ConfirmDialog";
import PocketMode from "@/components/run/PocketMode";
import RunDone from "@/components/run/RunDone";
import RunMap from "@/components/run/RunMap";
import VoiceDialog from "@/components/run/VoiceDialog";
import { useAuth } from "@/contexts/AuthContext";
import { useRunner, type Runner } from "@/hooks/useRunner";
import { useSessionMotion } from "@/hooks/useSessionMotion";
import { useLocked } from "@/hooks/useLocked";
import { useUnits } from "@/hooks/useUnits";
import { readDistance } from "@/lib/run/files";
import type { Point } from "@/lib/run/geo";
import { guideMinutes, guideOf, STEP } from "@/lib/run/guides";
import { clearDraft, loadDraft, type RunDraft, type RunPlan } from "@/lib/run/live";
import { bestsOf, caloriesOf, climbOf, nameFor, paceUnit, showDistance, showPace, showTime, SPORTS, unitMetres, unitName, type RunSummary } from "@/lib/run/stats";
import { saveRun } from "@/lib/run/store";
import { pause } from "@/lib/run/tracker";
import { profileKg, type UnitSystem } from "@/lib/units";
import "@/components/run/run.css";

const SIGNAL = { off: "", searching: "Looking for you", weak: "Weak signal", good: "Good signal" };
const goalWords = (plan: RunPlan, units: UnitSystem) => { const guide = guideOf(plan.guide), goal = plan.goal; return guide ? guide.name : plan.ghost ? `Racing ${plan.ghost.name}` : !goal ? "As far as you like" : "metres" in goal ? `${showDistance(goal.metres, units, goal.metres % unitMetres(units) ? 1 : 0)} ${unitName(units)}` : `${Math.round(goal.seconds / 60)} minutes`; };

/** For the people at home. Kilojoy itself never tells anyone that someone is out right now. */
async function tellSomeone(plan: RunPlan, here: { lat: number; lng: number } | null) {
  const guide = guideOf(plan.guide), goal = plan.goal, minutes = guide ? guideMinutes(guide) : goal ? "seconds" in goal ? goal.seconds / 60 : goal.metres / 1000 * (plan.sport === "ride" ? 3 : plan.sport === "run" ? 7 : 12) : null, back = minutes ? new Date(Date.now() + (minutes + 10) * 60_000).toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit" }) : null;
  const text = `I'm heading out for a ${SPORTS[plan.sport].noun}.${back ? ` I should be back by ${back}.` : ""}${here ? ` I'm starting here: https://www.google.com/maps?q=${here.lat.toFixed(5)},${here.lng.toFixed(5)}` : ""}`;
  try { if (navigator.share) { await navigator.share({ text }); return; } await navigator.clipboard.writeText(text); toast.success("Message copied. Paste it to someone you trust."); } catch (error) { if ((error as Error).name !== "AbortError") toast.error("That didn't work here. Send someone a message yourself before you go."); }
}

function GuideStrip({ run, units }: { run: Runner; units: UnitSystem }) {
  const guide = run.guide!, here = run.step, sizes = guide.steps.map(step => step.seconds ?? step.metres! * .36), next = here ? guide.steps[here.index + 1] : guide.steps[0];
  return <div className="guide-now" data-tone={STEP[(here?.step ?? guide.steps[0]).kind].tone}>
    {here && <p className="guide-step"><strong>{here.done && !next ? "All done" : STEP[here.step.kind].label}</strong><span>{here.done ? "" : here.step.seconds ? showTime(Math.ceil(here.left)) : `${Math.ceil(here.left / 10) * 10} m`}</span></p>}
    <div className="guide-track" role="progressbar" aria-label="Session" aria-valuemin={0} aria-valuemax={guide.steps.length} aria-valuenow={(here?.index ?? 0) + 1}>{guide.steps.map((step, i) => <i key={i} data-tone={STEP[step.kind].tone} style={{ flexGrow: sizes[i] }}><b style={{ width: `${!here || i > here.index ? 0 : i < here.index ? 100 : here.part * 100}%` }} /></i>)}</div>
    {here && next && <p className="guide-next">Next: {STEP[next.kind].label.toLowerCase()}, {next.seconds ? showTime(next.seconds) : next.metres! >= 1000 ? `${showDistance(next.metres!, units, 1)} ${unitName(units)}` : `${next.metres} m`}</p>}
  </div>;
}

function Live({ uid, plan, draft, onFinish }: { uid: string; plan: RunPlan; draft: RunDraft | null; onFinish: (run: Runner) => void }) {
  const go = useNavigate(), units = useUnits(), { motionEnabled } = useSessionMotion(), quiet = useLocked("guided"), run = useRunner({ uid, plan, draft, units, quiet }), { tracker, stage } = run, [pocket, setPocket] = useState(false), [voices, setVoices] = useState(false), [leaving, setLeaving] = useState(false);
  const indoors = plan.sport === "treadmill", paused = tracker.phase === "paused" && stage === "on", waiting = tracker.phase === "waiting" && stage === "on", goal = run.goal, byDistance = !!goal && "metres" in goal, part = goal ? Math.min(1, (byDistance ? run.metres / goal.metres : run.seconds / (goal as { seconds: number }).seconds)) : null;
  const leave = () => { if (stage === "on") setLeaving(true); else go("/run"); };
  // Indoors there is nothing to measure, so the clock is the star. Everywhere else it is the distance.
  const clockFirst = indoors || (!!goal && !byDistance);
  return <div className={`member-shell run-live ${indoors ? "is-indoors" : ""} ${stage === "on" ? "is-on" : ""}`}>
    {!indoors && <RunMap className="run-live-map" points={stage === "on" ? tracker.points : []} breaks={tracker.breaks} here={tracker.here} ghost={run.ghostHere} follow label="Where you are" />}
    <header className="run-live-top"><button type="button" aria-label={stage === "on" ? "Leave" : "Back"} onClick={leave}><ArrowLeft size={21} /></button>{!indoors && <span className="run-signal" data-signal={run.trouble ? "none" : run.signal} role="status"><Satellite size={16} />{run.trouble ? "No location" : SIGNAL[run.signal]}</span>}{quiet ? <span className="w-11" /> : <button type="button" aria-label={run.voice.on ? "Voice, on" : "Voice, off"} onClick={() => setVoices(true)}>{run.voice.on ? <Volume2 size={21} /> : <VolumeX size={21} />}</button>}</header>
    <main className="run-panel">
      {stage === "on" && <h1 className="sr-only">{SPORTS[plan.sport].label}</h1>}
      {run.guide && <GuideStrip run={run} units={units} />}
      {stage !== "on" ? <div className="run-ready">
        <h1>{SPORTS[plan.sport].label}</h1><p>{run.guide ? `${goalWords(plan, units)}, ${guideMinutes(run.guide)} minutes` : goalWords(plan, units)}</p>
        {run.trouble === "denied" && !indoors ? <div className="run-notice" role="alert"><MapPinOff size={20} /><div><strong>Kilojoy can't see where you are</strong><p>Tap the icon next to the web address, allow location, and come back here. In the app: phone settings, Apps, Kilojoy, Permissions.</p></div></div>
          : run.trouble && !indoors ? <div className="run-notice" role="alert"><MapPinOff size={20} /><div><strong>This device has no location</strong><p>You can still time it here and type the distance in afterwards.</p></div></div>
          : !indoors && run.signal !== "good" ? <p className="run-hint">{run.signal === "weak" ? "You can go. The first stretch may be a little rough." : "Step outside, away from walls. It takes a few seconds."}</p> : <p className="run-hint">{indoors ? "Starts the clock. You'll type the distance in at the end." : "Got you. Ready when you are."}</p>}
        <button type="button" className="run-go" disabled={stage === "count"} onClick={run.start}><AnimatePresence mode="popLayout" initial={false}><motion.span key={stage === "count" ? run.count : "go"} initial={motionEnabled ? { scale: 1.7, opacity: 0 } : false} animate={{ scale: 1, opacity: 1 }} exit={motionEnabled ? { scale: .5, opacity: 0 } : undefined} transition={{ duration: .28 }}>{stage === "count" ? run.count : "Start"}</motion.span></AnimatePresence></button>
        {!indoors && <button type="button" className="run-tell" onClick={() => void tellSomeone(plan, tracker.here)}><Send size={17} />Tell someone where you're going</button>}
      </div> : <>
        <div className="run-main" aria-live="off"><p className="run-big"><strong>{clockFirst ? showTime(run.seconds) : showDistance(run.metres, units)}</strong><span>{clockFirst ? "" : unitName(units)}</span></p>
          {(paused || waiting) && <p className="run-state">{paused ? "Paused" : "Waiting for you to move"}</p>}</div>
        {part !== null && <div className="run-goal"><div role="progressbar" aria-label="Goal" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(part * 100)}><i style={{ width: `${part * 100}%` }} /></div><span>{part >= 1 ? "Goal reached" : `of ${goalWords({ ...plan, ghost: null, guide: null }, units)}`}</span></div>}
        <dl className="run-numbers">{[...(clockFirst ? indoors ? [] : [["Distance", showDistance(run.metres, units), unitName(units)]] : [["Time", showTime(run.seconds), ""]]), ...(indoors ? [] : [["Now", showPace(waiting || paused ? null : run.speed, units, plan.sport), paceUnit(units, plan.sport)], ["Average", showPace(run.average, units, plan.sport), paceUnit(units, plan.sport)]])].map(([label, value, unit]) => <div key={label}><dt>{label}</dt><dd>{value}<small>{unit}</small></dd></div>)}</dl>
        {run.ahead !== null && <p className="run-ghost" data-tone={run.ahead >= 0 ? "mint" : "amber"}><i aria-hidden="true" />{Math.abs(run.ahead) < 2 ? "Level with last time" : `${showTime(Math.abs(run.ahead))} ${run.ahead > 0 ? "ahead of" : "behind"} last time`}</p>}
        {run.slept > 0 && <div className="run-notice" role="alert"><Lock size={20} /><div><strong>Your phone was asleep for {run.slept < 90 ? `${run.slept} seconds` : `${Math.round(run.slept / 60)} minutes`}</strong><p>It can't follow you with the screen off, so that part is a straight line. Use pocket mode instead.</p><button type="button" onClick={run.forgive}>Got it</button></div></div>}
        {run.full && <p className="run-hint" role="alert">This phone's storage is full. Don't close this page until you've finished.</p>}
        <div className="run-buttons">{paused ? <><button type="button" className="run-stop" onClick={() => onFinish(run)}><Flag size={24} fill="currentColor" /><span>Finish</span></button><button type="button" className="run-play" onClick={run.carryOn}><Play size={30} fill="currentColor" /><span>Carry on</span></button></> : <><button type="button" className="run-pocket" onClick={() => setPocket(true)}><Lock size={22} /><span>Pocket</span></button><button type="button" className="run-play" onClick={run.hold}><Pause size={30} fill="currentColor" /><span>Pause</span></button><button type="button" className="run-pocket" onClick={() => void tellSomeone(plan, tracker.here)} disabled={indoors}><Send size={21} /><span>Tell</span></button></>}</div>
      </>}
    </main>
    {pocket && <PocketMode metres={run.metres} seconds={run.seconds} units={units} paused={paused} onOpen={() => setPocket(false)} />}
    {voices && <VoiceDialog voice={run.voice} onChange={run.setVoice} onClose={() => setVoices(false)} />}
    <ConfirmDialog open={leaving} onOpenChange={setLeaving} title="Leave this screen?" description="It pauses here and stays safe on this phone. You can pick it up again from the Run page." confirm="Pause and leave" cancel="Stay" onConfirm={() => { if (tracker.phase !== "paused") run.hold(); go("/run"); }} />
  </div>;
}

/** A treadmill knows how far it went. Kilojoy has to ask. */
function TypeDistance({ indoors, seconds, units, onSave, onGone }: { indoors: boolean; seconds: number; units: UnitSystem; onSave: (metres: number) => void; onGone: () => void }) {
  const [text, setText] = useState(""), metres = readDistance(text, units), wild = metres !== null && metres / seconds > 7.5;
  return <div className="member-shell run-typed"><form onSubmit={event => { event.preventDefault(); if (metres && !wild) onSave(metres); }}><h1>{indoors ? "What does it say on the treadmill?" : "How far was it?"}</h1><p>{showTime(seconds)} on the clock.</p><label><span className="sr-only">Distance in {units === "imperial" ? "miles" : "kilometres"}</span><input autoFocus inputMode="decimal" autoComplete="off" value={text} onChange={event => setText(event.target.value)} placeholder="5.0" maxLength={8} /><span>{unitName(units)}</span></label>
    {wild ? <p role="alert" className="text-destructive">That would be faster than anyone has ever run. Check the number.</p> : metres ? <p>{showPace(metres / seconds, units)} {paceUnit(units)}</p> : <p>&nbsp;</p>}
    <button type="submit" className="member-action large w-full" disabled={!metres || wild}>Save it</button><button type="button" className="run-throw" onClick={onGone}>Throw it away</button></form></div>;
}

export default function RunLive() {
  const { state } = useLocation(), go = useNavigate(), { user, userProfile } = useAuth(), units = useUnits(), uid = user?.uid ?? "";
  // Something still open always comes first. A reload within a minute carries on; anything longer comes back paused.
  const [draft] = useState(() => { const saved = uid ? loadDraft(uid) : null; if (saved && Date.now() - saved.savedAt > 60_000 && saved.tracker.phase !== "paused") pause(saved.tracker, saved.savedAt); return saved; }), [asked] = useState(() => state?.plan as RunPlan | undefined), plan = draft?.plan ?? asked;
  const [typing, setTyping] = useState<Runner | null>(null), [over, setOver] = useState<{ run: RunSummary; points: Point[]; breaks: number[] } | null>(null), kg = useMemo(() => profileKg(userProfile) ?? 72, [userProfile]);
  if (!user || (!plan && !over)) return <Navigate to="/run" replace />;

  const save = async (live: Runner, distance: number) => {
    const { tracker } = live, seconds = live.seconds, points = tracker.points, at = tracker.startedAt, climb = climbOf(points), guide = live.guideDone ? live.guide : undefined;
    const run: RunSummary = { id: live.id, sport: tracker.sport, name: guide?.name ?? nameFor(tracker.sport, new Date(at)), at, distance, seconds, climb, kcal: caloriesOf(tracker.sport, distance, climb, kg) || null, source: typing ? "typed" : "gps", line: "", bests: tracker.sport === "run" ? bestsOf(points) : {}, note: "", feel: null, shoe: null, guide: guide?.id ?? null, bridged: Math.round(tracker.bridged) };
    try { const { line: _line, ...rest } = run; await saveRun(uid, rest, points, tracker.breaks); clearDraft(uid); setTimeout(() => live.say({ what: "finish", metres: distance, seconds }, true), 300); setTyping(null); setOver({ run, points, breaks: tracker.breaks }); window.scrollTo({ top: 0 }); go("/run/live", { replace: true, state: null }); }
    catch { toast.error("This couldn't be saved. Free up some space on this phone and press Finish again. Nothing is lost yet."); }
  };
  const finish = (live: Runner) => {
    if (live.tracker.sport === "treadmill") { if (live.seconds < 30) { live.drop(); toast("That was too short to keep."); go("/run", { replace: true }); } else setTyping(live); return; }
    // No signal the whole way still leaves a time worth keeping.
    if (live.metres < 50 && live.seconds >= 120) { setTyping(live); return; }
    if (live.metres < 50) { live.drop(); toast("You hardly moved, so there was nothing to keep."); go("/run", { replace: true }); return; }
    void save(live, live.metres);
  };
  if (over) return <RunDone uid={uid} units={units} {...over} onDone={() => go(`/run/activity?id=${over.run.id}`, { replace: true })} onGone={() => { toast("Gone."); go("/run", { replace: true }); }} />;
  if (typing) return <TypeDistance indoors={typing.tracker.sport === "treadmill"} seconds={typing.seconds} units={units} onSave={metres => void save(typing, metres)} onGone={() => { typing.drop(); go("/run", { replace: true }); }} />;
  return <Live uid={uid} plan={plan!} draft={draft} onFinish={finish} />;
}
