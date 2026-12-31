import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Award, ChevronRight, CloudOff, Flag, Flame, LockKeyhole, Pencil, Play, Plus, Trophy } from "lucide-react";
import { toast } from "sonner";
import ConfirmDialog from "@/components/ConfirmDialog";
import AppLayout from "@/components/layout/AppLayout";
import AddRun from "@/components/run/AddRun";
import GoPanel, { Ladder } from "@/components/run/GoPanel";
import RouteArt, { heatColour } from "@/components/run/RouteArt";
import Shoes from "@/components/run/Shoes";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { useRuns, useRunSettings } from "@/hooks/useRuns";
import { useLocked } from "@/hooks/useLocked";
import { useUnits } from "@/hooks/useUnits";
import { LADDER } from "@/lib/run/guides";
import { clearDraft, loadDraft } from "@/lib/run/live";
import { allBests, medalsOf, onFoot, paceUnit, showDistance, showPace, showTime, SPORTS, unitMetres, unitName, weeksOf, weekStreak, type RunSummary } from "@/lib/run/stats";
import type { RunSettings } from "@/lib/run/store";
import { historyFrom } from "@/lib/free-limits";
import { countOf, profileKg, type UnitSystem } from "@/lib/units";
import "@/components/run/run.css";

const day = (at: number) => new Date(at).toLocaleDateString("en-ZA", { day: "numeric", month: "short", ...(new Date(at).getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** The week as one road with a flag at the end. Every outing is a piece of it. */
function Week({ runs, settings, save, units }: { runs: RunSummary[]; settings: RunSettings; save: (change: Partial<RunSettings>) => Promise<void>; units: UnitSystem }) {
  const now = Date.now(), weeks = weeksOf(runs, now), week = weeks.at(-1)!, goal = settings.weekGoal, streak = weekStreak(runs, now), [open, setOpen] = useState(false), [pick, setPick] = useState(goal), left = goal - week.metres, each = unitMetres(units), size = Math.round(pick / each), whole = Math.max(goal, week.metres), today = (new Date(now).getDay() + 6) % 7;
  const mine = runs.filter(run => onFoot(run) && run.at >= week.from && run.at <= now).sort((a, b) => a.at - b.at), days = DAYS.map((_, i) => mine.filter(run => (new Date(run.at).getDay() + 6) % 7 === i).reduce((sum, run) => sum + run.distance, 0)), longest = Math.max(goal / 3, ...days), before = weeks.slice(0, 7), most = Math.max(...before.map(item => item.metres), goal);
  const words = week.metres >= goal ? "That's your week done. The rest is for fun." : week.metres ? `${showDistance(left + 5, units, 1)} ${unitName(units)} to go.` : "A new week. Nothing on the clock yet.";
  return <section className="member-card run-week" aria-label="This week"><div className="flex items-center justify-between gap-3"><h2 className="run-title !m-0">This week on foot</h2><button type="button" className="run-small" onClick={() => { setPick(goal); setOpen(true); }}><Pencil size={14} />Goal</button></div>
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2"><p className="run-week-far"><strong>{week.metres ? showDistance(week.metres, units, 1) : "0"}</strong><span>of {Math.round(goal / each)} {unitName(units)}</span></p>{streak > 1 && <p className="run-streak"><Flame size={16} aria-hidden="true" />{streak} weeks in a row</p>}</div>
    <div className="week-road" aria-hidden="true"><div>{mine.map((run, i) => <i key={run.id} style={{ width: `${run.distance / whole * 100}%`, background: heatColour(mine.length > 1 ? i / (mine.length - 1) : .5) }} />)}</div><Flag size={19} className={week.metres >= goal ? "is-there" : ""} /></div>
    <p className="text-[15px] text-muted-foreground">{words}</p>
    <ol className="week-days">{days.map((metres, i) => <li key={i} className={`${metres ? "is-out" : ""} ${i === today ? "is-today" : ""}`} aria-label={`${DAYS[i]}${i === today ? ", today" : ""}: ${metres ? `${showDistance(metres, units, 1)} ${unitName(units)}` : "nothing"}`}><span>{metres > 0 && <b style={{ height: `${Math.max(24, metres / longest * 100)}%` }}>{showDistance(metres, units, metres >= 10 * each ? 0 : 1)}</b>}</span>{DAYS[i]}</li>)}</ol>
    {before.some(item => item.metres > 0) && <div className="week-past"><span>Last 7 weeks</span><div role="img" aria-label={`The seven weeks before: ${before.map(item => `${showDistance(item.metres, units, 0)} ${unitName(units)}`).join(", ")}`}>{before.map(item => <i key={item.from} className={item.metres >= goal ? "is-full" : ""} style={{ height: `${Math.max(9, item.metres / most * 100)}%` }} />)}</div></div>}
    {open && <Dialog open onOpenChange={setOpen}><DialogContent className="member-shell !min-h-0 max-w-sm rounded-3xl"><DialogHeader className="text-left"><DialogTitle>How far in a week?</DialogTitle><DialogDescription>Runs, walks and hikes count. Pick something you'd manage in a busy week.</DialogDescription></DialogHeader>
      <p className="run-week-far justify-center"><strong>{size}</strong><span>{unitName(units)}</span></p><input type="range" min={2} max={units === "imperial" ? 60 : 100} value={size} onChange={event => setPick(Number(event.target.value) * each)} aria-label={`Weekly goal in ${unitName(units)}`} className="run-range" /><button type="button" className="member-action large w-full" onClick={() => void save({ weekGoal: Math.round(pick) }).then(() => setOpen(false), () => { toast.error("That couldn't be saved. Try again."); })}>Set goal</button></DialogContent></Dialog>}</section>;
}
function Bests({ bests, units }: { bests: ReturnType<typeof allBests>; units: UnitSystem }) {
  return <section className="member-card p-5 sm:p-6" aria-label="Best times"><h2 className="run-title !m-0">Best times</h2>{bests.length ? <ul className="mt-3 divide-y divide-border">{bests.map(best => <li key={best.id}><Link to={`/run/activity?id=${best.run.id}`} className="flex min-h-14 items-center gap-3"><Trophy size={18} className="shrink-0 text-tone-amber" /><span className="min-w-0 flex-1"><strong className="block text-[15px]">{best.label}</strong><span className="block truncate text-sm text-muted-foreground">{showPace(best.metres / best.seconds, units)} {paceUnit(units)}, {day(best.run.at)}</span></span><span className="text-lg font-bold tabular-nums">{showTime(best.seconds)}</span><ChevronRight size={16} className="text-muted-foreground" /></Link></li>)}</ul> : <p className="mt-3 text-[15px] text-muted-foreground">Run a kilometre outside and your fastest one shows up here. Kilojoy looks for it anywhere in the run.</p>}</section>;
}

/** Every run is a drawing. The wall is what people come back to look at. */
function Wall({ runs, waiting, units, onAdd }: { runs: RunSummary[]; waiting: Set<string>; units: UnitSystem; onAdd: () => void }) {
  const [many, setMany] = useState(12), limited = useLocked("history"), from = historyFrom(), recent = limited ? runs.filter(run => run.at >= from) : runs, older = runs.length - recent.length, total = runs.reduce((sum, run) => sum + run.distance, 0);
  return <section aria-label="Your lines"><div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3"><div><h2 className="wall-title">Every line is somewhere you went</h2><p className="mt-1.5 text-[15px] text-muted-foreground">{countOf(runs.length, "outing")}, {showDistance(total, units, 0)} {unitName(units)}, {countOf(Math.max(1, Math.round(runs.reduce((sum, run) => sum + run.seconds, 0) / 3600)), "hour")}</p></div><button type="button" className="member-action secondary" onClick={onAdd}><Plus size={17} />Add one you did</button></div>
    <ul className="wall">{recent.slice(0, many).map((run, i) => <li key={run.id} className={i ? "" : "is-latest"}><Link to={`/run/activity?id=${run.id}`}><RouteArt line={run.line} metres={run.distance} width={200} height={170} /><span className="wall-far"><strong>{showDistance(run.distance, units)}</strong> {unitName(units)}</span><span className="wall-name">{run.name}</span><span className="wall-when">{day(run.at)}, {showPace(run.distance / Math.max(1, run.seconds), units, run.sport)} {paceUnit(units, run.sport)}{waiting.has(run.id) && <CloudOff size={13} aria-label="Waiting to sync" />}</span></Link></li>)}</ul>
    {recent.length > many && <button type="button" className="member-action secondary mt-5 w-full" onClick={() => setMany(value => value + 24)}>Show more</button>}
    {older > 0 && <p className="mt-5 text-[15px] text-muted-foreground">{countOf(older, "older outing")} from before {day(from)} {older === 1 ? "is" : "are"} saved too. <Link to="/membership?feature=history" className="font-semibold text-primary underline">See your full history</Link></p>}</section>;
}

export default function Run() {
  const { user, userProfile } = useAuth(), go = useNavigate(), units = useUnits(), { runs, state, waiting, retry } = useRuns(), { settings, save } = useRunSettings(), uid = user!.uid, [adding, setAdding] = useState(false), [draft, setDraft] = useState(() => loadDraft(uid)), [dropping, setDropping] = useState(false);
  const finished = useMemo(() => new Set(runs.flatMap(run => run.guide ?? [])), [runs]), bests = useMemo(() => allBests(runs), [runs]), medals = useMemo(() => medalsOf(runs), [runs]), last = runs[0]?.sport, climbing = LADDER.some(guide => finished.has(guide.id)), able = runs.some(run => run.sport === "run" && run.distance >= 5000), climbs = !draft && !finished.has("first5-8") && (climbing || !able), blank = state === "loading" && !runs.length;
  return <AppLayout><h1 className="sr-only">Run</h1><div className="mx-auto max-w-6xl space-y-6 p-4 md:p-7">
    {draft && <section aria-label="Unfinished" className="run-resume"><div className="min-w-0"><strong>You're still out there</strong><p>{showDistance(draft.tracker.distance, units)} {unitName(units)} into your {SPORTS[draft.plan.sport].noun}. It's paused and safe.</p></div><div><button type="button" onClick={() => setDropping(true)}>Throw away</button><button type="button" className="is-main" onClick={() => go("/run/live")}><Play size={17} fill="currentColor" />Carry on</button></div></section>}
    {!draft && <GoPanel key={last ?? "new"} runs={runs} units={units} last={last} />}
    <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-2"><Week runs={runs} settings={settings} save={save} units={units} />{blank ? <div className="min-h-80 animate-pulse rounded-3xl bg-secondary" /> : climbs ? <Ladder key={finished.size} finished={finished} onStart={guide => go("/run/live", { state: { plan: { sport: "run", guide: guide.id } } })} /> : <Bests bests={bests} units={units} />}</div>
    {state === "failed" && !runs.length ? <div role="alert" className="member-card p-8 text-center"><p>Your runs couldn't load. You can still go for one, and it will be saved here.</p><button type="button" className="member-action mt-4" onClick={retry}>Try again</button></div>
      : blank ? <div role="status" aria-label="Loading your runs" className="wall">{[1, 2, 3, 4].map(key => <div key={key} className="h-60 animate-pulse rounded-3xl bg-secondary" />)}</div>
      : runs.length ? <Wall runs={runs} waiting={waiting} units={units} onAdd={() => setAdding(true)} /> : <section className="member-card wall-empty"><div><h2>Your first line goes here</h2><p>Every time you go out, Kilojoy draws the way you went. Around the block counts.</p><button type="button" className="member-action secondary mt-5" onClick={() => setAdding(true)}><Plus size={17} />Add one you did</button></div><RouteArt points={EXAMPLE} width={420} height={230} draw /></section>}
    {runs.length > 0 && <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
      {climbs && <Bests bests={bests} units={units} />}<div className={climbs ? "" : "lg:col-span-2"}><Shoes runs={runs} settings={settings} save={save} units={units} /></div>
      <section className="member-card p-5 sm:p-6 lg:col-span-2" aria-label="Medals"><h2 className="run-title !m-0">Medals</h2><ul className="medals">{medals.map(medal => <li key={medal.id} className={medal.at ? "is-won" : ""}><span>{medal.at ? <Award size={26} strokeWidth={1.8} /> : <LockKeyhole size={20} />}</span><strong>{medal.title}</strong><small>{medal.at ? day(medal.at) : medal.how}</small></li>)}</ul></section></div>}
    <p className="text-sm text-muted-foreground">Your routes are yours. Nobody sees where you went unless you share it, and Kilojoy never shows anyone that you're out right now.</p>
    {adding && <AddRun uid={uid} units={units} kg={profileKg(userProfile) ?? 72} runs={runs} onClose={() => setAdding(false)} />}
    <ConfirmDialog open={dropping} onOpenChange={setDropping} danger title="Throw this one away?" description="The distance and the route so far are deleted for good." confirm="Throw it away" cancel="Keep it" onConfirm={() => { clearDraft(uid); setDraft(null); }} />
  </div></AppLayout>;
}
/** A made-up loop with a made-up pace, for people who don't have a line of their own yet. */
const EXAMPLE = Array.from({ length: 120 }, (_, i) => { const a = i / 119 * Math.PI * 2, r = 1 + .3 * Math.sin(a * 2 + 1) + .16 * Math.cos(a * 3) + .05 * Math.sin(a * 8); return { lat: (1 - Math.cos(a)) * r / 1e2, lng: Math.sin(a) * r * 1.9 / 1e2, d: i * 42, t: i * 14 + 60 * Math.sin(i / 119 * Math.PI * 4) }; });
