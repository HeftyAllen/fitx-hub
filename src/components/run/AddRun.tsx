import { useRef, useState } from "react";
import { FileUp, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { readDistance, readDuration, readRunFile, type FileRun } from "@/lib/run/files";
import { bestsOf, caloriesOf, climbOf, nameFor, paceUnit, showDistance, showPace, showTime, SPORTS, unitName, type RunSummary } from "@/lib/run/stats";
import { saveRun } from "@/lib/run/store";
import type { Sport } from "@/lib/run/tracker";
import { countOf, type UnitSystem } from "@/lib/units";

const field = "h-12 w-full rounded-xl border border-border bg-secondary px-3 text-base focus:outline-none focus:ring-2 focus:ring-primary/50", localNow = () => { const now = new Date(); return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };

/** For runs Kilojoy wasn't there for: typed in, or brought over from a watch or another app. */
export default function AddRun({ uid, units, kg, runs, onClose }: { uid: string; units: UnitSystem; kg: number; runs: RunSummary[]; onClose: () => void }) {
  const [way, setWay] = useState<"file" | "type">("file"), [found, setFound] = useState<FileRun[]>([]), [wrong, setWrong] = useState<string[]>([]), [busy, setBusy] = useState(false), picker = useRef<HTMLInputElement>(null);
  const [sport, setSport] = useState<Sport>("run"), [far, setFar] = useState(""), [long, setLong] = useState(""), [when, setWhen] = useState(localNow), metres = readDistance(far, units), seconds = readDuration(long), at = Date.parse(when), limit = sport === "ride" ? 28 : 7.5, wild = !!metres && !!seconds && metres / seconds > limit;
  // The same run twice is almost always the same file picked twice, or a watch that ran alongside Kilojoy.
  const known = (run: FileRun) => runs.some(item => Math.abs(item.at - run.at) < 120_000);
  const read = async (files: File[]) => {
    setBusy(true); const good: FileRun[] = [], bad: string[] = [];
    for (const file of files.slice(0, 50)) { try { const run = readRunFile(await file.text(), file.name); if (known(run) || good.some(item => item.at === run.at)) bad.push(`${file.name}: you already have this one.`); else good.push(run); } catch (error) { bad.push(`${file.name}: ${(error as Error).message}`); } }
    setFound(good); setWrong(bad); setBusy(false);
  };
  const save = async () => {
    setBusy(true);
    try {
      if (way === "file") for (const run of found) { const climb = climbOf(run.points); await saveRun(uid, { id: crypto.randomUUID(), sport: run.sport, name: run.name || nameFor(run.sport, new Date(run.at)), at: run.at, distance: run.distance, seconds: run.seconds, climb, kcal: caloriesOf(run.sport, run.distance, climb, kg) || null, source: "file", bests: run.sport === "run" ? bestsOf(run.points) : {}, note: "", feel: null, shoe: null, guide: null, bridged: 0 }, run.points, run.breaks); }
      else if (metres && seconds) await saveRun(uid, { id: crypto.randomUUID(), sport, name: nameFor(sport, new Date(at)), at, distance: metres, seconds, climb: 0, kcal: caloriesOf(sport, metres, 0, kg) || null, source: "typed", bests: {}, note: "", feel: null, shoe: null, guide: null, bridged: 0 }, [], []);
      toast.success(way === "file" && found.length > 1 ? `${countOf(found.length, "activity", "activities")} added` : "Added to your lines"); onClose();
    } catch { setBusy(false); toast.error("This device's storage is full, so it couldn't be saved."); }
  };
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}><DialogContent className="member-shell !min-h-0 max-h-[92vh] max-w-md overflow-y-auto rounded-3xl"><DialogHeader className="text-left"><DialogTitle className="text-xl">Add one you already did</DialogTitle><DialogDescription>From your watch, another app, or your own memory.</DialogDescription></DialogHeader>
    <div role="tablist" aria-label="How" className="grid grid-cols-2 rounded-2xl bg-secondary p-1">{([["file", "From a file"], ["type", "Type it in"]] as const).map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={way === id} onClick={() => setWay(id)} className={`rounded-xl py-2.5 text-sm font-semibold ${way === id ? "bg-card shadow-sm" : "text-muted-foreground"}`}>{label}</button>)}</div>
    {way === "file" ? <div className="space-y-4"><input ref={picker} type="file" hidden multiple accept=".gpx,.tcx,application/gpx+xml,application/xml,text/xml" aria-label="Choose GPX or TCX files" onChange={event => { const files = [...event.target.files ?? []]; event.target.value = ""; if (files.length) void read(files); }} />
      <button type="button" className="run-drop" disabled={busy} onClick={() => picker.current?.click()} onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); void read([...event.dataTransfer.files]); }}>{busy ? <Loader2 className="animate-spin" /> : <FileUp size={26} />}<strong>Choose GPX or TCX files</strong><small>Garmin Connect, Strava, Coros, Suunto, Polar and most others can export one. In Garmin Connect on a computer: open the activity, the gear, Export to GPX.</small></button>
      {found.length > 0 && <ul className="space-y-2">{found.map(run => <li key={run.at} className="rounded-xl bg-secondary px-4 py-3"><strong className="block text-[15px]">{run.name || nameFor(run.sport, new Date(run.at))}</strong><span className="text-sm text-muted-foreground">{SPORTS[run.sport].label}, {showDistance(run.distance, units)} {unitName(units)} in {showTime(run.seconds)}, {new Date(run.at).toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric" })}</span></li>)}</ul>}
      {wrong.length > 0 && <ul role="alert" className="space-y-1 text-sm text-destructive">{wrong.map(line => <li key={line} className="break-words">{line}</li>)}</ul>}
      <button type="button" className="member-action large w-full" disabled={!found.length || busy} onClick={() => void save()}>{found.length > 1 ? `Add all ${found.length}` : "Add it"}</button></div>
    : <form className="space-y-4" onSubmit={event => { event.preventDefault(); if (metres && seconds && !wild) void save(); }}>
      <label className="block space-y-1.5 text-sm font-medium">What was it?<select className={field} value={sport} onChange={event => setSport(event.target.value as Sport)}>{Object.entries(SPORTS).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}</select></label>
      <div className="grid grid-cols-2 gap-3"><label className="block space-y-1.5 text-sm font-medium">Distance ({unitName(units)})<input className={field} inputMode="decimal" value={far} onChange={event => setFar(event.target.value)} placeholder="5.2" maxLength={9} /></label><label className="block space-y-1.5 text-sm font-medium">Time<input className={field} value={long} onChange={event => setLong(event.target.value)} placeholder="31:20" maxLength={9} /></label></div>
      <label className="block space-y-1.5 text-sm font-medium">When<input type="datetime-local" className={field} value={when} max={localNow()} onChange={event => setWhen(event.target.value)} /></label>
      <p className={`min-h-5 text-sm ${wild ? "text-destructive" : "text-muted-foreground"}`} role="status">{wild ? "That's faster than anyone has gone. Check the distance and the time." : metres && seconds ? `${showPace(metres / seconds, units, sport)} ${paceUnit(units, sport)}` : far && !metres ? "Write the distance as a number, like 5.2." : long && !seconds ? "Write the time as minutes, or like 31:20." : ""}</p>
      <button type="submit" className="member-action large w-full" disabled={!metres || !seconds || wild || busy || !Number.isFinite(at) || at > Date.now() + 60_000}>Add it</button></form>}
  </DialogContent></Dialog>;
}
