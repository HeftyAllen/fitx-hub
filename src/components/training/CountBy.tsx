import { countBy } from "@/lib/holds";
import "./session.css";

type Counted = { name?: string; equipment?: string; timed?: boolean; sides?: boolean };
/** Counted or timed, and whether a timed one is done on each side. */
export default function CountBy({ exercise, name = "", onChange }: { exercise: Counted; name?: string; onChange: (change: { timed?: boolean; sides?: boolean; reps?: number }) => void }) {
  const timed = !!exercise.timed, of = name && ` for ${name}`;
  return <div className="count-by">
    <div role="group" aria-label={`How to count${of}`}><button type="button" aria-pressed={!timed} onClick={() => { if (timed) onChange(countBy(exercise, false)); }}>Reps</button><button type="button" aria-pressed={timed} onClick={() => { if (!timed) onChange(countBy(exercise, true)); }}>Timer</button></div>
    {timed && <label><input type="checkbox" aria-label={`Each side${of}`} checked={!!exercise.sides} onChange={event => onChange({ sides: event.target.checked })} />Left and right</label>}
  </div>;
}
