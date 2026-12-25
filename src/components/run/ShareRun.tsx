import { useMemo, useState } from "react";
import { EyeOff, Map as MapIcon, Spline } from "lucide-react";
import ShareDialog, { useSocialMe } from "@/components/community/ShareDialog";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { usingPostgres } from "@/lib/data/firestore";
import { encodeLine, hideEnds, shapeOnly, sketch, type Point } from "@/lib/run/geo";
import type { RunSummary } from "@/lib/run/stats";

/** Runs can only be shared once the community knows what a run is, and only while the community is open. */
export function useCanShareRuns() { const { data: me } = useSocialMe(), open = useFeatureAccess().getAccess("community").state !== "disabled"; return usingPostgres && open && !!me?.open && !!me.routes; }
type Show = "shape" | "map" | "none";

/** Decides what others may see of where someone was. The safest answer that still looks good is already chosen. */
export default function ShareRun({ run, points, hide, onClose }: { run: RunSummary; points: Point[]; hide: number; onClose: () => void }) {
  const [show, setShow] = useState<Show>(points.length > 1 ? "shape" : "none"), away = Math.max(200, hide), cut = useMemo(() => hideEnds(points, away), [points, away]);
  const route = useMemo(() => show === "shape" && points.length > 1 ? { route: encodeLine(shapeOnly(sketch(points, 70))) } : show === "map" && cut.length > 1 ? { route: encodeLine(sketch(cut, 90)), place: true } : {}, [show, points, cut]);
  const choices: [Show, typeof Spline, string, string][] = [["shape", Spline, "Just the shape", "The drawing of your route. Nobody can tell where it was"], ...(cut.length > 1 ? [["map", MapIcon, "On a real map", `Everything within ${away} m of your start and finish is cut off`] as [Show, typeof Spline, string, string]] : []), ["none", EyeOff, "No route", "Only the numbers"]];
  return <ShareDialog kind="run" onClose={onClose} text="" details={{ title: run.name.slice(0, 120), sport: run.sport, distanceM: Math.round(run.distance), seconds: Math.round(run.seconds), ...(run.climb >= 5 ? { climbM: run.climb } : {}), ...route }}>
    {points.length > 1 && <fieldset className="route-choice"><legend>What people see of your route</legend>{choices.map(([id, Icon, label, about]) => <label key={id}><input type="radio" name="route" checked={show === id} onChange={() => setShow(id)} /><Icon size={19} aria-hidden="true" /><span><strong>{label}</strong><small>{about}</small></span></label>)}</fieldset>}
  </ShareDialog>;
}
