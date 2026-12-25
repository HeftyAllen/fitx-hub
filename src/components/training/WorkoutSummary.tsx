import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { ArrowUp, Share2 } from "lucide-react";
import ShareDialog from "@/components/community/ShareDialog";
import SyncStatus from "@/components/SyncStatus";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { useSessionMotion } from "@/hooks/useSessionMotion";
import { useUnits } from "@/hooks/useUnits";
import { usingPostgres } from "@/lib/data/firestore";
import { readyWorkout } from "@/lib/ready-workouts";
import { countOf, plural, showWeight, weightLabel } from "@/lib/units";
import { amount, bestSet, clock, doneSets, lastTimeFor, volumeOf, type LastTime, type SessionExercise } from "@/lib/workout";
import "./session.css";

const COLOURS = ["#1c57d6", "#c8202b", "#f0b400", "#178a49", "hsl(var(--primary))"];
/** What the session came to, and what got better since last time. */
export default function WorkoutSummary({ id, name, seconds, exercises, past, notes, onDone }: { id?: string; name: string; seconds: number; exercises: SessionExercise[]; past: Map<string, LastTime>; notes: Record<string, string>; onDone: () => void }) {
  const units = useUnits(), label = weightLabel(units), { motionEnabled } = useSessionMotion(), [sharing, setSharing] = useState(false);
  const canShare = useFeatureAccess().getAccess("community").state !== "disabled" && usingPostgres;
  const sets = exercises.reduce((sum, ex) => sum + doneSets(ex).length, 0), volume = volumeOf(exercises), written = Object.entries(notes).filter(([, text]) => text.trim());
  const bits = useMemo(() => Array.from({ length: 36 }, (_, i) => ({ left: Math.random() * 100, size: 6 + Math.random() * 8, delay: Math.random() * .7, time: 2.2 + Math.random() * 1.4, turn: 300 + Math.random() * 500, colour: COLOURS[i % COLOURS.length] })), []);
  const facts: [string, string][] = [["Time", clock(seconds)], [plural(sets, "Set"), String(sets)], [plural(exercises.length, "Exercise"), String(exercises.length)], ...(volume > 0 ? [["Lifted", `${Math.round(showWeight(volume, units)).toLocaleString("en-ZA")} ${label}`] as [string, string]] : [])];
  return <div className="member-shell session-over">
    {motionEnabled && sets > 0 && <div className="session-confetti" aria-hidden="true">{bits.map((bit, index) => <motion.i key={index} style={{ left: `${bit.left}%`, width: bit.size, height: bit.size, background: bit.colour }} initial={{ y: -30, opacity: 1 }} animate={{ y: "105vh", opacity: [1, 1, 0], rotate: bit.turn }} transition={{ duration: bit.time, delay: bit.delay, ease: "easeIn" }} />)}</div>}
    <main>
      <p className="session-place">{name}</p><h1>{sets ? "Another session in the books." : "Nothing logged this time."}</h1><SyncStatus />
      <dl className="session-facts">{facts.map(([title, value]) => <div key={title}><dt>{title}</dt><dd>{value}</dd></div>)}</dl>
      {exercises.length > 0 && <ul className="session-results">{exercises.map((exercise, index) => { const best = bestSet(doneSets(exercise))!, before = bestSet(lastTimeFor(past, exercise.name)?.sets ?? []), up = before && before.weight > 0 ? best.weight - before.weight : 0;
        return <li key={index}><div><strong>{exercise.name}</strong><small>{countOf(doneSets(exercise).length, "set")}</small></div><p>{best.weight ? `${showWeight(best.weight, units)} ${label} × ${best.reps}` : amount(best.reps, exercise.timed, exercise.sides)}{up > .05 && <span><ArrowUp size={13} strokeWidth={3} />{showWeight(up, units)} {label}</span>}</p></li>; })}</ul>}
      {written.length > 0 && <div className="session-written"><h2>Your notes</h2>{written.map(([exercise, text]) => <p key={exercise}><strong>{exercise}</strong>{text}</p>)}</div>}
      <div className="session-after">{canShare && sets > 0 && <button type="button" className="session-second" onClick={() => setSharing(true)}><Share2 size={18} />Share with the community</button>}<button type="button" className="session-primary" onClick={onDone}>Back to your training</button></div>
    </main>
    {sharing && <ShareDialog kind="workout" onClose={() => setSharing(false)} details={{ title: (name || "Workout").slice(0, 120), minutes: Math.max(1, Math.round(seconds / 60)), sets, exercises: exercises.length, ...(volume > 0 ? { volumeKg: Math.round(volume) } : {}), ...(readyWorkout(id) ? { ready: id } : {}) }} />}
  </div>;
}
