import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Bike, Check, ChevronDown, Footprints, LockKeyhole, Mountain, PersonStanding, Timer, Volume2, VolumeX, type LucideIcon } from "lucide-react";
import ProPrompt from "@/components/member/ProPrompt";
import { useLocked } from "@/hooks/useLocked";
import { useSessionMotion } from "@/hooks/useSessionMotion";
import { VOICES } from "@/lib/run/coach";
import { GUIDES, guideMinutes, LADDER, STEP, type Guide } from "@/lib/run/guides";
import { loadVoice, saveVoice, type RunPlan } from "@/lib/run/live";
import { showDistance, showTime, SPORTS, unitMetres, unitName, type RunSummary } from "@/lib/run/stats";
import type { Sport } from "@/lib/run/tracker";
import type { UnitSystem } from "@/lib/units";
import Figure from "./Figure";
import Outside from "./Outside";
import { heatColour } from "./RouteArt";
import { postsFor, type Course } from "./scenery";
import VoiceDialog from "./VoiceDialog";

const ICONS: Record<Sport, LucideIcon> = { run: Footprints, walk: PersonStanding, hike: Mountain, ride: Bike, treadmill: Timer };
const GUIDED = { title: "Run with someone in your ear", text: "Sessions tell you when to run and when to walk, zero to 5 km takes you there in eight steps, and a voice counts every kilometre with you. Tracking your runs on a map stays free." };
type Aim = "free" | "distance" | "time" | "ghost" | "guide";
/** The plan in as few words as it takes. It is the headline, so choosing something is reading it. */
function planWords(sport: Sport, now: Aim, size: number, minutes: number, units: UnitSystem, against: RunSummary | undefined, session: Guide | undefined, usual: number | null): [string, string] {
  const label = sport === "treadmill" ? "Run" : SPORTS[sport].label, unit = unitName(units), half = size > 13 && size < 22, metres = size * unitMetres(units);
  if (now === "distance") return [half && sport === "run" ? "Run a half marathon" : `${label} ${size} ${unit}`, usual ? `About ${aboutTime(metres / usual)} at your usual pace.` : `Turn around at ${size / 2 % 1 ? (size / 2).toFixed(1) : size / 2} ${unit} and you're home when it's done.`];
  if (now === "time") return [`${label} for ${minutes === 60 ? "an hour" : minutes === 90 ? "an hour and a half" : `${minutes} minutes`}`, sport === "treadmill" ? "Set the speed you like. The clock does the rest." : "Head back when you hear halfway."];
  if (now === "ghost" && against) return [`Beat ${showTime(against.seconds)}`, `You did ${showDistance(against.distance, units, 1)} ${unit} on ${new Date(against.at).toLocaleDateString("en-ZA", { day: "numeric", month: "long" })}. Same again, only quicker.`];
  if (now === "guide" && session) return [session.name, `${session.about}. ${guideMinutes(session)} minutes.`];
  return sport === "treadmill" ? ["Run indoors", "Start the belt and go. Type in the distance when you're done."] : [`Just ${label.toLowerCase()}`, "No plan. Go out, and turn around when you feel like it."];
}
const aboutTime = (seconds: number) => { const minutes = Math.max(5, Math.round(seconds / 300) * 5); return minutes < 60 ? `${minutes} minutes` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`; };

/** Choose, if there is anything to choose, and go. Someone in a hurry only needs the big button. */
export default function GoPanel({ runs, units, last }: { runs: RunSummary[]; units: UnitSystem; last?: Sport }) {
  const limited = useLocked("guided"), [asking, setAsking] = useState(false), go = useNavigate(), [sport, setSport] = useState<Sport>(last ?? "run"), [aim, setAim] = useState<Aim>("free"), [size, setSize] = useState(5), [minutes, setMinutes] = useState(30), [guide, setGuide] = useState(GUIDES[0].id), [voice, setVoice] = useState(loadVoice), [voices, setVoices] = useState(false), each = unitMetres(units), unit = unitName(units);
  const rivals = useMemo(() => { const same = runs.filter(run => run.sport === sport && run.source !== "typed" && run.line && run.distance >= 1000), seen = new Set<string>(); return [...same].sort((a, b) => a.seconds / a.distance - b.seconds / b.distance).filter(run => { const key = String(Math.round(run.distance / each)); return !seen.has(key) && !!seen.add(key); }).sort((a, b) => a.distance - b.distance).slice(0, 6); }, [runs, sport, each]), [rival, setRival] = useState(""), against = rivals.find(run => run.id === rival) ?? rivals[0];
  const usual = useMemo(() => { const speeds = runs.filter(run => run.sport === sport && run.seconds > 300).slice(0, 10).map(run => run.distance / run.seconds).sort((a, b) => a - b); return speeds.length > 1 ? speeds[Math.floor(speeds.length / 2)] : null; }, [runs, sport]);
  const guides = GUIDES.filter(item => item.sport === sport), aims: [Aim, string][] = [["free", "Just go"], ...(sport === "treadmill" ? [] : [["distance", "Distance"] as [Aim, string]]), ["time", "Time"], ...(rivals.length ? [["ghost", "Beat yourself"] as [Aim, string]] : []), ...(guides.length ? [["guide", "Session"] as [Aim, string]] : [])], now = aims.some(([id]) => id === aim) ? aim : "free", session = guides.find(item => item.id === guide) ?? guides[0];
  const plan: RunPlan = { sport, ...(now === "distance" ? { goal: { metres: size * each } } : now === "time" ? { goal: { seconds: minutes * 60 } } : now === "ghost" && against ? { ghost: { id: against.id, name: against.name }, goal: { metres: against.distance } } : now === "guide" && session ? { guide: session.id } : {}) };
  const course = useMemo<Course>(() => {
    if (now === "distance") return { marks: postsFor(size, ""), end: `${size} ${unit}` };
    if (now === "time") return { marks: [1, 2, 3].map(part => ({ at: part / 4, label: part === 2 ? "halfway" : "" })), end: minutes >= 60 ? minutes === 60 ? "1 h" : "1½ h" : `${minutes} min` };
    if (now === "ghost" && against) { const far = Math.round(against.distance / each * 10) / 10; return { marks: postsFor(far, ""), end: `${far} ${unit}`, rival: true }; }
    if (now === "guide" && session) { const sizes = session.steps.map(step => step.seconds ?? step.metres! * .36), whole = sizes.reduce((sum, part) => sum + part, 0); let at = 0; return { marks: [], end: `${guideMinutes(session)} min`, blocks: session.steps.map((step, i) => { const from = at / whole; at += sizes[i]; return { from, to: at / whole, tone: STEP[step.kind].tone }; }) }; }
    return { marks: [], end: "", open: true };
  }, [now, size, unit, minutes, against, each, session]);
  const chips = (label: string, list: [number, string][], value: number, set: (value: number) => void) => <div role="radiogroup" aria-label={label} className="go-chips">{list.map(([amount, text]) => <button key={amount} type="button" role="radio" aria-checked={value === amount} onClick={() => set(amount)}>{text}</button>)}</div>;
  const far: [number, string][] = [[1, "1"], [3, "3"], [5, "5"], [10, "10"], units === "imperial" ? [13.1, "Half"] : [21.1, "Half"]], [title, about] = planWords(sport, now, size, minutes, units, against, session, usual), voiceName = limited ? "Voice coach" : voice.on ? `${VOICES.find(item => item.id === voice.style)!.name} voice` : "No voice";
  return <section className="go" aria-label="Start">
    <div className="go-top"><div role="radiogroup" aria-label="What are you doing?" className="go-sports">{(Object.keys(SPORTS) as Sport[]).map(id => { const Icon = ICONS[id]; return <button key={id} type="button" role="radio" aria-checked={sport === id} onClick={() => setSport(id)}><Icon size={20} strokeWidth={2} aria-hidden="true" /><span>{SPORTS[id].label}</span></button>; })}</div>
      <button type="button" className="go-voice" aria-label={voiceName} onClick={() => limited ? setAsking(true) : setVoices(true)}>{limited ? <LockKeyhole size={18} aria-hidden="true" /> : voice.on ? <Volume2 size={19} aria-hidden="true" /> : <VolumeX size={19} aria-hidden="true" />}<span>{voiceName}</span></button></div>
    <div className="go-plan"><p className="go-title">{title}</p><p className="go-about">{about}</p></div>
    <div className="go-choose"><div role="radiogroup" aria-label="How far?" className="go-aims">{aims.map(([id, label]) => <button key={id} type="button" role="radio" aria-checked={now === id} onClick={() => id === "guide" && limited ? setAsking(true) : setAim(id)}>{label}{id === "guide" && limited && <LockKeyhole size={14} className="ml-1.5 inline align-[-1px]" aria-label="locked" />}</button>)}</div>
      {now === "distance" ? chips(`Distance in ${unit}`, far.map(([amount, text]) => [amount, text === "Half" ? text : `${text} ${unit}`]), size, setSize) : now === "time" ? chips("Time in minutes", [[20, "20 min"], [30, "30 min"], [45, "45 min"], [60, "1 hour"], [90, "1½ hours"]], minutes, setMinutes)
        : now === "ghost" && against ? <label className="go-select"><span className="sr-only">Which one?</span><select value={against.id} onChange={event => setRival(event.target.value)}>{rivals.map(run => <option key={run.id} value={run.id}>{showDistance(run.distance, units, 1)} {unit} in {showTime(run.seconds)}, {new Date(run.at).toLocaleDateString("en-ZA", { day: "numeric", month: "short" })}</option>)}</select><ChevronDown size={18} aria-hidden="true" /></label>
        : now === "guide" && session ? <label className="go-select"><span className="sr-only">Which session?</span><select value={session.id} onChange={event => setGuide(event.target.value)}>{guides.map(item => <option key={item.id} value={item.id}>{item.name}, {guideMinutes(item)} min</option>)}</select><ChevronDown size={18} aria-hidden="true" /></label> : null}</div>
    <Outside sport={sport} course={course} play={[sport, now, now === "distance" ? size : now === "time" ? minutes : now === "ghost" ? against?.id : now === "guide" ? session?.id : ""].join()}><button type="button" className="go-button" onClick={event => { event.stopPropagation(); go("/run/live", { state: { plan } }); }}>Go</button></Outside>
    {voices && <VoiceDialog voice={voice} onChange={change => setVoice(old => { const next = { ...old, ...change }; saveVoice(next); return next; })} onClose={() => setVoices(false)} />}
    {asking && <ProPrompt feature="guided" {...GUIDED} onClose={() => setAsking(false)} />}
  </section>;
}

/** Eight steps up to 5 km. The next one is always the one to press, and someone is standing on it. */
export function Ladder({ finished, onStart }: { finished: Set<string>; onStart: (guide: Guide) => void }) {
  const next = LADDER.find(guide => !finished.has(guide.id)) ?? LADDER.at(-1)!, [open, setOpen] = useState(next.id), at = Math.max(0, LADDER.findIndex(guide => guide.id === open)), shown = LADDER[at], count = LADDER.filter(guide => finished.has(guide.id)).length, { motionEnabled } = useSessionMotion(), limited = useLocked("guided"), [asking, setAsking] = useState(false);
  return <section className="member-card ladder" aria-label="From zero to 5 km"><div><h2 className="run-title !m-0">From zero to 5 km</h2><p className="mt-1 text-[15px] text-muted-foreground">{count ? `${count} of 8 done. No calendar, no catching up.` : "Never run before? Start on the lowest step."}</p></div>
    <div className="stairs"><div role="radiogroup" aria-label="Steps" className="ladder-steps">{LADDER.map((guide, i) => <button key={guide.id} type="button" role="radio" aria-checked={guide.id === shown.id} aria-label={`Step ${i + 1}: ${guide.name}${finished.has(guide.id) ? ", done" : ""}`} className={finished.has(guide.id) ? "is-done" : ""} style={{ height: `${stepHeight(i)}%`, ["--step" as string]: heatColour(i / 7) }} onClick={() => setOpen(guide.id)}><span>{finished.has(guide.id) ? <Check size={17} strokeWidth={3} aria-hidden="true" /> : i + 1}</span></button>)}</div>
      <motion.svg className="stairs-me" viewBox="-22 -74 44 81" aria-hidden="true" initial={false} animate={{ left: `${(at + .5) * 12.5}%`, bottom: `${stepHeight(at)}%` }} transition={motionEnabled ? { type: "spring", stiffness: 190, damping: 20 } : { duration: 0 }}><Figure sport="run" mid /></motion.svg></div>
    <div className="ladder-now"><div className="min-w-0 flex-1"><strong>{shown.name}</strong><p>{shown.about}. {guideMinutes(shown)} minutes with the walk before and after.</p></div><button type="button" className="member-action large" onClick={() => limited ? setAsking(true) : onStart(shown)}>{limited && <LockKeyhole size={17} aria-hidden="true" />}{finished.has(shown.id) ? "Do it again" : "Start this one"}</button></div>{asking && <ProPrompt feature="guided" {...GUIDED} onClose={() => setAsking(false)} />}</section>;
}
const stepHeight = (i: number) => 18 + i * 6.9;
