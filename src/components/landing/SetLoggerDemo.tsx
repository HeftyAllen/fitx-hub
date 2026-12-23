import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, RotateCcw } from "lucide-react";

const SETS = [{ reps: 10, kg: 60 }, { reps: 10, kg: 60 }, { reps: 8, kg: 65 }];
const REST_SECONDS = 60;
const RING = 2 * Math.PI * 20;

/** A working miniature of the live workout screen. Nothing here is saved. */
export default function SetLoggerDemo({ ctaTo, ctaLabel }: { ctaTo: string; ctaLabel: string }) {
  const [logged, setLogged] = useState(1);
  const [rest, setRest] = useState(0);
  const done = logged === SETS.length;
  const volume = SETS.slice(0, logged).reduce((total, set) => total + set.reps * set.kg, 0);

  useEffect(() => {
    if (rest <= 0) return;
    const timer = window.setTimeout(() => setRest(seconds => seconds - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [rest]);

  const logSet = () => {
    const next = logged + 1;
    setLogged(next);
    setRest(next < SETS.length ? REST_SECONDS : 0);
  };

  return (
    <section aria-label="Try logging a set" className="member-card landing-card [--natural:372px]">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Barbell bench press</h2>
          <p className="landing-card-hint mt-1 text-xs text-muted-foreground">Try it. This is how a workout feels in the app.</p>
        </div>
        <div className="relative h-12 w-12 shrink-0" role="img" aria-label={rest ? `${rest} seconds of rest left` : `${logged} of ${SETS.length} sets logged`}>
          <svg viewBox="0 0 48 48" className="h-full w-full -rotate-90" aria-hidden="true">
            <circle cx="24" cy="24" r="20" fill="none" strokeWidth="4" className="stroke-secondary" />
            <circle cx="24" cy="24" r="20" fill="none" strokeWidth="4" strokeLinecap="round"
              className={rest ? "stroke-warning" : "stroke-primary"} strokeDasharray={RING}
              strokeDashoffset={RING * (1 - (rest ? rest / REST_SECONDS : logged / SETS.length))}
              style={{ transition: "stroke-dashoffset .4s" }} />
          </svg>
          <span aria-hidden="true" className="absolute inset-0 grid place-items-center text-xs font-semibold tabular-nums">{rest ? `${rest}s` : `${logged}/${SETS.length}`}</span>
        </div>
      </div>

      <ol className="landing-sets">
        {SETS.map((set, index) => {
          const complete = index < logged;
          return (
            <li key={index} className={`flex min-h-0 items-center justify-between gap-2 whitespace-nowrap rounded-xl border px-3 text-sm sm:px-4 transition-colors ${complete ? "border-success/40 bg-success/10" : "border-border bg-secondary/50"}`}>
              <span className="font-medium">Set {index + 1}</span>
              <span className="tabular-nums text-muted-foreground">{set.reps} × {set.kg} kg</span>
              {complete
                ? <span className="inline-flex w-[84px] items-center justify-end gap-1.5 text-xs font-semibold text-success"><Check size={15} />Logged</span>
                : <button type="button" onClick={logSet} disabled={index !== logged} aria-label={`Log set ${index + 1}`} className="member-action h-[min(40px,calc(100%-6px))] w-[84px] !p-0 disabled:opacity-35">Log set</button>}
            </li>
          );
        })}
      </ol>

      <div className="landing-card-foot flex min-h-9 items-center justify-between gap-4" aria-live="polite">
        <p className="whitespace-nowrap text-sm text-muted-foreground"><strong className="mr-1.5 whitespace-nowrap text-lg font-semibold tabular-nums text-foreground sm:text-xl">{volume.toLocaleString()} kg</strong>lifted</p>
        {done && (
          <div className="flex shrink-0 items-center gap-1">
            <button type="button" onClick={() => setLogged(1)} aria-label="Start the demo again" className="member-icon-button"><RotateCcw size={16} /></button>
            <Link to={ctaTo} className="member-action whitespace-nowrap !px-3.5 !py-2.5">{ctaLabel}</Link>
          </div>
        )}
      </div>
    </section>
  );
}
