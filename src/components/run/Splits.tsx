import { useMemo } from "react";
import { MountainSnow } from "lucide-react";
import type { Point } from "@/lib/run/geo";
import { climbOf, paceUnit, showDistance, showPace, splitsOf, timeAt, unitMetres, unitName } from "@/lib/run/stats";
import type { Sport } from "@/lib/run/tracker";
import type { UnitSystem } from "@/lib/units";
import { heatColour } from "./RouteArt";

/** One ribbon for each kilometre. Longer and warmer is quicker, so the shape of the run reads at a glance. */
export default function Splits({ points, units, sport }: { points: Point[]; units: UnitSystem; sport: Sport }) {
  const splits = useMemo(() => splitsOf(points, unitMetres(units)), [points, units]); if (splits.length < 2) return null;
  const speeds = splits.map(split => split.metres / Math.max(1, split.seconds)), whole = speeds.filter((_, i) => splits[i].metres > unitMetres(units) * .9), low = Math.min(...whole), high = Math.max(...whole), wide = Math.max(high - low, high * .1), quickest = whole.length > 1 ? speeds.indexOf(high) : -1, hills = splits.some(split => (split.climb ?? 0) >= 5);
  return <section aria-label="Splits"><h2 className="run-title">{units === "imperial" ? "Mile by mile" : "Kilometre by kilometre"}</h2>
    <ol className="splits">{splits.map((split, i) => { const part = Math.max(0, Math.min(1, (speeds[i] - (high - wide)) / wide)), bit = split.metres < unitMetres(units) * .97; return <li key={i}><span className="splits-n">{bit ? showDistance(split.metres, units) : i + 1}</span><span className="splits-bar"><i style={{ width: `${42 + part * 58}%`, background: heatColour(part) }} /><b>{showPace(speeds[i], units, sport)}</b>{i === quickest && <em>quickest</em>}</span>{hills && <span className="splits-up">{split.climb ? <><MountainSnow size={13} aria-hidden="true" />{split.climb} m</> : ""}</span>}</li>; })}</ol>
    <p className="mt-2 text-sm text-muted-foreground">{paceUnit(units, sport) === `/${unitName(units)}` ? `Minutes for each ${units === "imperial" ? "mile" : "kilometre"}` : `Speed in ${paceUnit(units, sport)}`}</p></section>;
}
/** The hills, drawn from the side. Only when there were some. */
export function Hills({ points, units }: { points: Point[]; units: UnitSystem }) {
  const shape = useMemo(() => {
    const high = points.flatMap(point => point.h === undefined ? [] : [point]), climb = climbOf(points); if (high.length < 10 || climb < 10) return null;
    const total = high.at(-1)!.d || 1, rows = Array.from({ length: 80 }, (_, i) => { const d = i / 79 * total, near = high.filter(point => Math.abs(point.d - d) < total / 60 + 25); return near.length ? near.reduce((sum, point) => sum + point.h!, 0) / near.length : null; }), known = rows.filter((row): row is number => row !== null), low = Math.min(...known), top = Math.max(...known), range = Math.max(top - low, 25); let last = known[0];
    return { climb, low: Math.round(low), top: Math.round(top), line: rows.map((row, i) => { last = row ?? last; return `${i ? "L" : "M"}${(i / 79 * 600).toFixed(1)} ${(112 - (last - low) / range * 92).toFixed(1)}`; }).join("") };
  }, [points]);
  if (!shape) return null; const total = points.at(-1)!.d, middle = timeAt(points, total / 2);
  return <section aria-label="Hills"><h2 className="run-title">The hills</h2><svg viewBox="0 0 600 120" preserveAspectRatio="none" role="img" aria-label={`Between ${shape.low} and ${shape.top} metres above the sea`} className="hills"><path d={`${shape.line}L600 120L0 120Z`} className="hills-fill" /><path d={shape.line} className="hills-line" vectorEffect="non-scaling-stroke" /></svg><p className="flex justify-between text-sm text-muted-foreground"><span>Up {shape.climb} m altogether</span><span>{middle ? `${showDistance(total, units, 1)} ${unitName(units)}` : ""}</span></p></section>;
}
