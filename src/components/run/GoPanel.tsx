import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bike, Footprints, Mountain, PersonStanding, Timer, Volume2, VolumeX, type LucideIcon } from "lucide-react";
import { VOICES } from "@/lib/run/coach";
import { GUIDES, guideMinutes, LADDER, STEP, type Guide } from "@/lib/run/guides";
import { loadVoice, saveVoice, type RunPlan } from "@/lib/run/live";
import { showDistance, showTime, SPORTS, unitMetres, unitName, type RunSummary } from "@/lib/run/stats";
import type { Sport } from "@/lib/run/tracker";
import type { UnitSystem } from "@/lib/units";
import { AllRoutes } from "./RouteArt";
import VoiceDialog from "./VoiceDialog";

const ICONS: Record<Sport, LucideIcon> = { run: Footprints, walk: PersonStanding, hike: Mountain, ride: Bike, treadmill: Timer };
type Aim = "free" | "distance" | "time" | "ghost" | "guide";
/** The steps of a session as a row of blocks, as wide as they are long and as tall as they are hard. */
export function GuideShape({ guide }: { guide: Guide }) { const tall = { warm: 34, easy: 50, run: 72, fast: 100, walk: 30, cool: 24 }; return <span className="guide-shape" aria-hidden="true">{guide.steps.map((step, i) => <i key={i} data-tone={STEP[step.kind].tone} style={{ flexGrow: step.seconds ?? step.metres! * .36, height: `${tall[step.kind]}%` }} />)}</span>; }

/** Choose, if there is anything to choose, and go. Someone in a hurry only needs the big button. */
export default function GoPanel({ runs, units, last }: { runs: RunSummary[]; units: UnitSystem; last?: Sport }) {
  const go = useNavigate(), [sport, setSport] = useState<Sport>(last ?? "run"), [aim, setAim] = useState<Aim>("free"), [size, setSize] = useState(5), [minutes, setMinutes] = useState(30), [guide, setGuide] = useState(GUIDES[0].id), [voice, setVoice] = useState(loadVoice), [voices, setVoices] = useState(false), each = unitMetres(units);
  const rivals = useMemo(() => { const same = runs.filter(run => run.sport === sport && run.source !== "typed" && run.line && run.distance >= 1000), seen = new Set<string>(); return [...same].sort((a, b) => a.seconds / a.distance - b.seconds / b.distance).filter(run => { const key = String(Math.round(run.distance / each)); return !seen.has(key) && !!seen.add(key); }).sort((a, b) => a.distance - b.distance).slice(0, 6); }, [runs, sport, each]), [rival, setRival] = useState(""), against = rivals.find(run => run.id === rival) ?? rivals[0];
  const guides = GUIDES.filter(item => item.sport === sport), aims: [Aim, string][] = [["free", "Just go"], ...(sport === "treadmill" ? [] : [["distance", "Distance"] as [Aim, string]]), ["time", "Time"], ...(rivals.length ? [["ghost", "Beat yourself"] as [Aim, string]] : []), ...(guides.length ? [["guide", "Session"] as [Aim, string]] : [])], now = aims.some(([id]) => id === aim) ? aim : "free", session = guides.find(item => item.id === guide) ?? guides[0];
  const plan: RunPlan = { sport, ...(now === "distance" ? { goal: { metres: size * each } } : now === "time" ? { goal: { seconds: minutes * 60 } } : now === "ghost" && against ? { ghost: { id: against.id, name: against.name }, goal: { metres: against.distance } } : now === "guide" && session ? { guide: session.id } : {}) };
  const chips = (label: string, list: [number, string][], value: number, set: (value: number) => void) => <div role="radiogroup" aria-label={label} className="go-chips">{list.map(([amount, text]) => <button key={amount} type="button" role="radio" aria-checked={value === amount} onClick={() => set(amount)}>{text}</button>)}</div>;
  const far: [number, string][] = [[1, "1"], [3, "3"], [5, "5"], [10, "10"], units === "imperial" ? [13.1, "Half"] : [21.1, "Half"]];
  return <section className="go" aria-label="Start"><AllRoutes lines={runs.map(run => run.line).filter(Boolean)} />
    <div className="go-body"><div role="radiogroup" aria-label="What are you doing?" className="go-sports">{(Object.keys(SPORTS) as Sport[]).map(id => { const Icon = ICONS[id]; return <button key={id} type="button" role="radio" aria-checked={sport === id} onClick={() => setSport(id)}><Icon size={23} strokeWidth={1.9} /><span>{SPORTS[id].label}</span></button>; })}</div>
      <div role="radiogroup" aria-label="How far?" className="go-aims">{aims.map(([id, label]) => <button key={id} type="button" role="radio" aria-checked={now === id} onClick={() => setAim(id)}>{label}</button>)}</div>
      <div className="go-more">{now === "free" ? <p>No plan. Go out, turn around when you feel like it.</p> : now === "distance" ? chips(`Distance in ${unitName(units)}`, far.map(([amount, text]) => [amount, text === "Half" ? text : `${text} ${unitName(units)}`]), size, setSize) : now === "time" ? chips("Time in minutes", [[20, "20 min"], [30, "30 min"], [45, "45 min"], [60, "1 hour"], [90, "1½ hours"]], minutes, setMinutes)
        : now === "ghost" && against ? <label><span className="sr-only">Which one?</span><select value={against.id} onChange={event => setRival(event.target.value)}>{rivals.map(run => <option key={run.id} value={run.id}>{showDistance(run.distance, units, 1)} {unitName(units)} in {showTime(run.seconds)}, {new Date(run.at).toLocaleDateString("en-ZA", { day: "numeric", month: "short" })}</option>)}</select></label>
        : session ? <div className="go-session"><label><span className="sr-only">Which session?</span><select value={session.id} onChange={event => setGuide(event.target.value)}>{guides.map(item => <option key={item.id} value={item.id}>{item.name}, {guideMinutes(item)} min</option>)}</select></label><GuideShape guide={session} /><p>{session.about}.</p></div> : null}</div>
      <div className="go-foot"><button type="button" className="go-button" onClick={() => go("/run/live", { state: { plan } })}>Go</button><button type="button" className="go-voice" onClick={() => setVoices(true)}>{voice.on ? <Volume2 size={18} /> : <VolumeX size={18} />}{voice.on ? `${VOICES.find(item => item.id === voice.style)!.name} voice` : "No voice"}</button></div></div>
    {voices && <VoiceDialog voice={voice} onChange={change => setVoice(old => { const next = { ...old, ...change }; saveVoice(next); return next; })} onClose={() => setVoices(false)} />}
  </section>;
}

/** Eight steps up to 5 km. The next one is always the one to press. */
export function Ladder({ finished, onStart }: { finished: Set<string>; onStart: (guide: Guide) => void }) {
  const next = LADDER.find(guide => !finished.has(guide.id)) ?? LADDER.at(-1)!, [open, setOpen] = useState(next.id), shown = LADDER.find(guide => guide.id === open) ?? next, count = LADDER.filter(guide => finished.has(guide.id)).length;
  return <section className="member-card ladder" aria-label="From zero to 5 km"><div><h2 className="run-title !m-0">From zero to 5 km</h2><p className="mt-1 text-[15px] text-muted-foreground">{count ? `${count} of 8 done. No calendar, no catching up.` : "Never run before? Start on the lowest step. Do each one as often as you like."}</p></div>
    <div role="radiogroup" aria-label="Steps" className="ladder-steps">{LADDER.map((guide, i) => <button key={guide.id} type="button" role="radio" aria-checked={guide.id === shown.id} aria-label={`Step ${i + 1}: ${guide.name}${finished.has(guide.id) ? ", done" : ""}`} className={finished.has(guide.id) ? "is-done" : guide.id === next.id ? "is-next" : ""} style={{ height: `${30 + i * 10}%` }} onClick={() => setOpen(guide.id)}><span>{i + 1}</span></button>)}</div>
    <div className="ladder-now"><div className="min-w-0 flex-1"><strong>{shown.name}</strong><p>{shown.about}. {guideMinutes(shown)} minutes with the walk before and after.</p></div><button type="button" className="member-action large" onClick={() => onStart(shown)}>{finished.has(shown.id) ? "Do it again" : "Start this one"}</button></div></section>;
}
