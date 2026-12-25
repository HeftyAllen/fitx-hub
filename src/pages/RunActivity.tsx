import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Download, Flag, Pencil, Share2, Trash2, Trophy } from "lucide-react";
import { toast } from "sonner";
import ConfirmDialog from "@/components/ConfirmDialog";
import AppLayout from "@/components/layout/AppLayout";
import RouteArt from "@/components/run/RouteArt";
import { FeelPicker, FEELS } from "@/components/run/RunDone";
import RunMap from "@/components/run/RunMap";
import ShareRun, { useCanShareRuns } from "@/components/run/ShareRun";
import Splits, { Hills } from "@/components/run/Splits";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { useOffline } from "@/contexts/OfflineContext";
import { useRuns, useRunSettings } from "@/hooks/useRuns";
import { useUnits } from "@/hooks/useUnits";
import { toGpx } from "@/lib/run/files";
import { decodeTrack, type Point } from "@/lib/run/geo";
import { newBests, paceUnit, showDistance, showPace, showTime, SPORTS, unitName, type RunSummary } from "@/lib/run/stats";
import { deleteRun, editRun, loadTrack, type RunSettings } from "@/lib/run/store";
import { countOf } from "@/lib/units";
import "@/components/run/run.css";

const NO_POINTS: Point[] = [];
function EditRun({ uid, run, settings, onClose }: { uid: string; run: RunSummary; settings: RunSettings; onClose: () => void }) {
  const [name, setName] = useState(run.name), [note, setNote] = useState(run.note), [feel, setFeel] = useState(run.feel), [shoe, setShoe] = useState(run.shoe ?? ""), [busy, setBusy] = useState(false);
  const save = async (event: React.FormEvent) => { event.preventDefault(); setBusy(true); try { await editRun(uid, run.id, { name: name.trim() || run.name, note: note.trim(), feel, shoe: shoe || null }); onClose(); } catch { setBusy(false); toast.error("That couldn't be saved. Check your connection and try again."); } };
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}><DialogContent className="member-shell !min-h-0 max-h-[92vh] max-w-md overflow-y-auto rounded-3xl"><DialogHeader className="text-left"><DialogTitle>Change the details</DialogTitle><DialogDescription>The distance and time stay as they were.</DialogDescription></DialogHeader>
    <form onSubmit={save} className="run-about !m-0"><FeelPicker value={feel} onChange={setFeel} /><label>Name<input value={name} maxLength={80} onChange={event => setName(event.target.value)} /></label><label>Note to yourself<textarea rows={3} value={note} maxLength={500} onChange={event => setNote(event.target.value)} /></label>
      {run.sport !== "ride" && settings.shoes.length > 0 && <label>Shoes<select value={shoe} onChange={event => setShoe(event.target.value)}><option value="">Not saying</option>{settings.shoes.filter(item => !item.retired || item.id === run.shoe).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}<button type="submit" className="member-action large w-full" disabled={busy}>{busy ? "Saving…" : "Save"}</button></form></DialogContent></Dialog>;
}

export default function RunActivity() {
  const [params] = useSearchParams(), id = params.get("id") ?? "", go = useNavigate(), { user } = useAuth(), uid = user!.uid, units = useUnits(), { runs, state, waiting } = useRuns(), { queue } = useOffline(), { settings } = useRunSettings(), can = useCanShareRuns(), run = runs.find(item => item.id === id), queued = queue.find(entry => entry.id === id)?.payload.run;
  const [editing, setEditing] = useState(false), [asking, setAsking] = useState(false), [sharing, setSharing] = useState(false);
  const track = useQuery({ queryKey: ["run-track", uid, id], queryFn: () => loadTrack(uid, id), enabled: !!run && !!run.line && !queued, staleTime: Infinity, retry: 1 });
  const points = useMemo(() => queued ? decodeTrack(queued.track) : track.data?.points ?? NO_POINTS, [queued, track.data]), breaks = (queued?.summary.breaks as number[] | undefined) ?? track.data?.breaks, bests = useMemo(() => run ? newBests(run, runs) : [], [run, runs]);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [id]);
  if (!run) return <AppLayout><div className="mx-auto max-w-3xl p-4 md:p-7">{state === "loading" ? <div role="status" aria-label="Loading" className="h-96 animate-pulse rounded-3xl bg-secondary" /> : <div className="member-card p-9 text-center"><h1 className="text-xl font-bold">This one isn't here</h1><p className="mt-2 text-muted-foreground">{state === "failed" ? "It couldn't load. Check your connection." : "It may have been deleted."}</p><Link to="/run" className="member-action mt-5">Back to Run</Link></div>}</div></AppLayout>;
  const speed = run.distance / Math.max(1, run.seconds), shoe = settings.shoes.find(item => item.id === run.shoe), Feel = run.feel ? FEELS[run.feel - 1] : null, routed = points.length > 1;
  const facts: [string, string, string][] = [["Time", showTime(run.seconds), ""], ["Average", showPace(speed, units, run.sport), paceUnit(units, run.sport)], ...(run.climb >= 5 ? [["Climbed", String(run.climb), "m"] as [string, string, string]] : []), ...(run.kcal ? [["Burned, about", String(run.kcal), "kcal"] as [string, string, string]] : [])];
  const save = () => { const link = document.createElement("a"); link.href = URL.createObjectURL(new Blob([toGpx(run.name, run.sport, run.at, points, breaks ?? [])], { type: "application/gpx+xml" })); link.download = `${run.name.replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase()}-${new Date(run.at).toISOString().slice(0, 10)}.gpx`; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 5000); };
  return <AppLayout><div className="mx-auto max-w-6xl space-y-6 p-4 md:p-7">
    <Link to="/run" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground"><ArrowLeft size={17} />Run</Link>
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <div className="run-stage">{routed ? <RunMap points={points} breaks={breaks} paint label={`The route of ${run.name}`} className="run-stage-map" /> : <div className="run-stage-map is-drawing">{run.line && track.isLoading ? <div role="status" aria-label="Loading the route" className="h-full w-full animate-pulse bg-secondary" /> : <RouteArt line={run.line} metres={run.distance} width={420} height={320} label={run.line ? "The line you went" : "Laps of a track"} />}</div>}
        {routed && <p className="heat-key"><span>Slower</span><i aria-hidden="true" /><span>Quicker</span></p>}{track.isError && <p role="alert" className="mt-3 text-sm text-muted-foreground">The full route couldn't load, so this is the light version. <button type="button" className="font-semibold text-primary" onClick={() => void track.refetch()}>Try again</button></p>}</div>
      <div className="space-y-6"><header><p className="text-[15px] text-muted-foreground">{new Date(run.at).toLocaleDateString("en-ZA", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}, {new Date(run.at).toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit" })}</p><h1 className="run-name">{run.name}</h1><p className="run-done-far !mt-3"><strong>{showDistance(run.distance, units)}</strong><span>{unitName(units)}</span></p></header>
        <dl className="run-facts">{facts.map(([label, value, unit]) => <div key={label}><dt>{label}</dt><dd>{value}{unit && <small>{unit}</small>}</dd></div>)}</dl>
        {bests.length > 0 && runs.length > 1 && <ul className="run-bests" aria-label="Bests on this day">{bests.map(best => <li key={best.id}><Trophy size={17} /><strong>{best.label}</strong><span>{showTime(best.seconds)}</span><small>{best.by === null ? "first time" : `${showTime(best.by)} quicker`}</small></li>)}</ul>}
        {(run.note || Feel || shoe) && <div className="space-y-2 text-[15px]">{run.note && <p className="whitespace-pre-wrap break-words leading-relaxed">{run.note}</p>}{(Feel || shoe) && <p className="text-muted-foreground">{[Feel && `Felt ${Feel[1].toLowerCase()}`, shoe && `in the ${shoe.name}`].filter(Boolean).join(", ")}</p>}</div>}
        <div className="flex flex-wrap gap-2">{can && <button type="button" className="member-action" disabled={track.isLoading} onClick={() => setSharing(true)}><Share2 size={16} />Share</button>}{routed && run.source !== "typed" && <button type="button" className="member-action secondary" onClick={() => go("/run/live", { state: { plan: { sport: run.sport, ghost: { id: run.id, name: run.name }, goal: { metres: run.distance } } } })}><Flag size={16} />Race this one</button>}<button type="button" className="member-action secondary" disabled={waiting.has(run.id)} onClick={() => setEditing(true)}><Pencil size={15} />Edit</button></div>
        {waiting.has(run.id) && <p className="text-sm text-muted-foreground">Saved on this phone and waiting for a connection.</p>}</div></div>
    <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-2"><Splits points={points} units={units} sport={run.sport} /><Hills points={points} units={units} /></div>
    {run.bridged > 45 && <p className="text-sm text-muted-foreground">The signal was gone for about {countOf(Math.max(1, Math.round(run.bridged / 60)), "minute")}, so that part is a straight line and the distance is a little short.</p>}
    <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-border pt-4 text-sm font-semibold">{routed && <button type="button" className="inline-flex min-h-11 items-center gap-2 text-muted-foreground hover:text-foreground" onClick={save}><Download size={16} />Download as GPX</button>}<button type="button" className="inline-flex min-h-11 items-center gap-2 text-destructive" onClick={() => setAsking(true)}><Trash2 size={16} />Delete this {SPORTS[run.sport].noun}</button></div>
    {editing && <EditRun uid={uid} run={run} settings={settings} onClose={() => setEditing(false)} />}{sharing && <ShareRun run={run} points={points} hide={settings.hide} onClose={() => setSharing(false)} />}
    <ConfirmDialog open={asking} onOpenChange={setAsking} danger title={`Delete ${run.name}?`} description="The route, the time and the distance are deleted for good, and it stops counting towards your week and your bests. If you shared it, that post stays until you delete it there." confirm="Delete" cancel="Keep it" onConfirm={() => void deleteRun(uid, run.id).then(() => { toast.success("Deleted"); go("/run", { replace: true }); }, () => { toast.error("It couldn't be deleted. Check your connection and try again."); })} />
  </div></AppLayout>;
}
