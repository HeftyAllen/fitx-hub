import { useMemo, useState } from "react";
import { Angry, Annoyed, Laugh, Meh, Share2, Smile, Trophy, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import ConfirmDialog from "@/components/ConfirmDialog";
import SyncStatus from "@/components/SyncStatus";
import { useRuns, useRunSettings } from "@/hooks/useRuns";
import type { Point } from "@/lib/run/geo";
import { guideOf } from "@/lib/run/guides";
import { newBests, paceUnit, showDistance, showPace, showTime, SPORTS, unitName, type RunSummary } from "@/lib/run/stats";
import { deleteRun, saveRun } from "@/lib/run/store";
import { countOf, type UnitSystem } from "@/lib/units";
import RouteArt from "./RouteArt";
import ShareRun, { useCanShareRuns } from "./ShareRun";
import Splits, { Hills } from "./Splits";

export const FEELS: [LucideIcon, string][] = [[Angry, "Awful"], [Annoyed, "Tough"], [Meh, "Okay"], [Smile, "Good"], [Laugh, "Flying"]];
export function FeelPicker({ value, onChange }: { value: number | null; onChange: (value: number | null) => void }) {
  return <div role="radiogroup" aria-label="How did it feel?" className="feels">{FEELS.map(([Icon, label], i) => <button key={label} type="button" role="radio" aria-checked={value === i + 1} onClick={() => onChange(value === i + 1 ? null : i + 1)}><Icon size={26} strokeWidth={1.8} /><span>{label}</span></button>)}</div>;
}
const LINES = ["That one's in the bank.", "Another line on the wall.", "Your legs will remember that one.", "Out the door, and back again.", "Nobody can take that one away."];
/** What to say at the end. The truest thing first: a best, a first, a finished session. */
function headline(run: RunSummary, bests: ReturnType<typeof newBests>, count: number) {
  const guide = guideOf(run.guide), better = bests.filter(best => best.by !== null).at(-1), first = bests.filter(best => best.id !== "mile" && best.id !== "1k").at(-1);
  if (better) return `Your fastest ${better.label} yet.`; if (guide?.rung === 8) return "You ran 5 km. All of it."; if (guide) return `${guide.name}. Done.`; if (count <= 1) return "Your very first line."; if (first) return `Your first ${first.label}.`;
  return LINES[[...run.id].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % LINES.length];
}

/** Straight after stopping. The run is already safe; this is for looking at it, naming it and telling people. */
export default function RunDone({ uid, run: made, points, breaks, units, onDone, onGone }: { uid: string; run: RunSummary; points: Point[]; breaks: number[]; units: UnitSystem; onDone: () => void; onGone: () => void }) {
  const { runs } = useRuns(), { settings } = useRunSettings(), can = useCanShareRuns(), [name, setName] = useState(made.name), [note, setNote] = useState(""), [feel, setFeel] = useState<number | null>(null), worn = settings.shoes.filter(shoe => !shoe.retired), [shoe, setShoe] = useState<string | null>(null), [asking, setAsking] = useState(false), [sharing, setSharing] = useState(false), [busy, setBusy] = useState(false);
  const pair = shoe ?? (made.sport !== "ride" && worn.length ? runs.find(run => run.id !== made.id && run.shoe && worn.some(item => item.id === run.shoe))?.shoe ?? "" : ""), run: RunSummary = { ...made, name: name.trim() || made.name, note: note.trim(), feel, shoe: pair || null }, bests = useMemo(() => newBests(made, runs), [made, runs]), others = runs.filter(item => item.id !== made.id).length;
  const keep = async () => { const { line: _line, ...rest } = run; await saveRun(uid, rest, points, breaks); };
  const done = async () => { setBusy(true); try { await keep(); onDone(); } catch { setBusy(false); toast.error("Your changes couldn't be saved on this device. The run itself is safe."); } };
  const facts: [string, string, string][] = [["Time", showTime(run.seconds), ""], ["Average", showPace(run.distance / Math.max(1, run.seconds), units, run.sport), paceUnit(units, run.sport)], ...(run.climb >= 5 ? [["Climbed", String(run.climb), "m"] as [string, string, string]] : []), ...(run.kcal ? [["Burned, about", String(run.kcal), "kcal"] as [string, string, string]] : [])];
  return <div className="member-shell run-done"><main>
    <div className="run-done-art"><RouteArt points={points} metres={run.distance} width={420} height={360} draw label={points.length > 1 ? "The line you ran" : "Laps of a track"} /></div>
    <div className="run-done-body"><p className="run-done-far"><strong>{showDistance(run.distance, units)}</strong><span>{unitName(units)}</span></p><h1>{headline(made, bests, others + 1)}</h1><SyncStatus />
      <dl className="run-facts">{facts.map(([label, value, unit]) => <div key={label}><dt>{label}</dt><dd>{value}{unit && <small>{unit}</small>}</dd></div>)}</dl>
      {bests.length > 0 && others > 0 && <ul className="run-bests" aria-label="New bests">{bests.map(best => <li key={best.id}><Trophy size={17} /><strong>{best.label}</strong><span>{showTime(best.seconds)}</span><small>{best.by === null ? "first time" : `${showTime(best.by)} quicker`}</small></li>)}</ul>}
      <section className="run-about"><h2 className="run-title">How did it feel?</h2><FeelPicker value={feel} onChange={setFeel} />
        <label>Name<input value={name} maxLength={80} onChange={event => setName(event.target.value)} placeholder={made.name} /></label>
        <label>Note to yourself<textarea rows={2} value={note} maxLength={500} onChange={event => setNote(event.target.value)} placeholder="Hot, headwind on the way back, legs felt fresh" /></label>
        {made.sport !== "ride" && worn.length > 0 && <label>Shoes<select value={pair} onChange={event => setShoe(event.target.value)}><option value="">Not saying</option>{worn.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}</section>
      <Splits points={points} units={units} sport={run.sport} /><Hills points={points} units={units} />
      {run.bridged > 45 && <p className="text-sm text-muted-foreground">The signal was gone for about {countOf(Math.max(1, Math.round(run.bridged / 60)), "minute")}, so that part is a straight line and the distance is a little short.</p>}
    </div></main>
    <footer className="run-done-foot">{can && <button type="button" className="member-action secondary large" onClick={() => setSharing(true)}><Share2 size={18} />Share</button>}<button type="button" className="member-action large flex-1" disabled={busy} onClick={() => void done()}>{busy ? "Saving…" : "Save and finish"}</button><button type="button" className="run-throw" onClick={() => setAsking(true)}>Throw it away</button></footer>
    {sharing && <ShareRun run={run} points={points} hide={settings.hide} onClose={() => setSharing(false)} />}
    <ConfirmDialog open={asking} onOpenChange={setAsking} danger title={`Throw this ${SPORTS[run.sport].noun} away?`} description="The route, the time and the distance are deleted for good. It won't count towards anything." confirm="Throw it away" cancel="Keep it" onConfirm={() => void deleteRun(uid, run.id).then(onGone, () => { toast.error("It couldn't be deleted. Check your connection and try again."); })} />
  </div>;
}
