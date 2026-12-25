import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AnimatePresence, motion, useMotionValueEvent, useScroll, useSpring, useTransform } from "framer-motion";
import { Award, Check, Flame } from "lucide-react";
import Barbell, { BAR_KG, loadedWeight, PLATE_FILL, type Plate } from "./Barbell";
import SetLoggerDemo from "./SetLoggerDemo";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useLandingMotion } from "./useLandingMotion";
import nutritionImg from "@/assets/landing-nutrition.jpg";

const MACROS = [
  { label: "Protein", now: 118, goal: 160, tone: "bg-primary" },
  { label: "Carbs", now: 196, goal: 260, tone: "bg-warning" },
  { label: "Fat", now: 52, goal: 72, tone: "bg-success" },
];
const KCAL = { now: 1724, goal: 2330 };
const CHALLENGE = { days: 30, done: 18 };

/** Counts up the first time it is seen. */
function Count({ to, moving }: { to: number; moving: boolean }) {
  const value = useSpring(moving ? 0 : to, { stiffness: 50, damping: 18 });
  const text = useTransform(value, current => Math.round(current).toLocaleString("en-US"));
  return <motion.span onViewportEnter={() => value.set(to)} viewport={{ once: true }}>{text}</motion.span>;
}

function MacroVisual({ moving }: { moving: boolean }) {
  return (
    <div className="landing-card relative overflow-hidden rounded-[1.5rem] !p-0 [--natural:430px]">
      <img src={nutritionImg} alt="Prepared meals next to a kitchen scale" width={1200} height={1200} className="absolute inset-0 h-full w-full object-cover" />
      <div className="member-card landing-macros">
        <p className="text-sm text-muted-foreground"><strong className="mr-1.5 text-2xl font-bold tabular-nums text-foreground sm:text-3xl"><Count to={KCAL.now} moving={moving} /></strong>of {KCAL.goal.toLocaleString("en-US")} kcal today</p>
        <ul>
          {MACROS.map(({ label, now, goal, tone }, index) => (
            <li key={label} className="text-xs">
              <div className="flex justify-between"><span className="font-medium">{label}</span><span className="tabular-nums text-muted-foreground">{now} / {goal} g</span></div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-secondary">
                <motion.div className={`h-full origin-left rounded-full ${tone}`} style={{ width: `${(now / goal) * 100}%` }} initial={moving ? { scaleX: 0 } : false} animate={{ scaleX: 1 }} transition={{ delay: .3 + index * .12, duration: .9, ease: [.16, 1, .3, 1] }} />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const TREND = "M6 26 C40 30 54 48 84 44 S130 40 156 66 S206 92 234 90 S286 110 314 128";
function TrendVisual({ moving }: { moving: boolean }) {
  return (
    <figure className="member-card landing-card [--natural:400px]">
      <div className="flex items-end justify-between gap-4">
        <p className="text-sm text-muted-foreground">Body weight<strong className="block text-3xl font-bold tabular-nums tracking-tight text-foreground sm:text-4xl">80 kg</strong></p>
        <p className="rounded-full bg-success/10 px-3 py-1.5 text-xs font-semibold text-success">4 kg down</p>
      </div>
      {/* The chart stretches to fill the card, so the line is wiped in and the end point sits on top. */}
      <div className="relative my-4 min-h-0 flex-1" role="img" aria-label="Example chart: weight falling from 84 kg to 80 kg over 12 weeks">
        <motion.svg viewBox="0 0 320 160" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" initial={moving ? { clipPath: "inset(-10% 100% -10% 0%)" } : false} animate={{ clipPath: "inset(-10% -2% -10% 0%)" }} transition={{ delay: .3, duration: 1.5, ease: "easeInOut" }}>
          {[26, 77, 128].map(y => <line key={y} x1="0" x2="320" y1={y} y2={y} className="stroke-border" vectorEffect="non-scaling-stroke" />)}
          <path d={`${TREND} V158 H6 Z`} className="fill-primary/10" />
          <path d={TREND} fill="none" strokeWidth="4" strokeLinecap="round" vectorEffect="non-scaling-stroke" className="stroke-primary" />
        </motion.svg>
        <motion.span className="absolute left-[98.1%] top-[80%] -ml-[7px] -mt-[7px] h-3.5 w-3.5 rounded-full bg-primary" initial={moving ? { scale: 0 } : false} animate={{ scale: 1 }} transition={{ delay: 1.7, type: "spring", stiffness: 300, damping: 14 }} />
      </div>
      <figcaption className="flex justify-between text-xs text-muted-foreground"><span>Week 1, 84 kg</span><span>Week 12, 80 kg</span></figcaption>
    </figure>
  );
}

function ChallengeVisual({ moving }: { moving: boolean }) {
  return (
    <div className="member-card landing-card [--natural:350px]">
      <div className="flex items-center gap-4">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-warning/15 text-warning"><Flame size={25} /></span>
        <div><p className="text-lg font-semibold">30-day challenge</p><p className="text-sm text-muted-foreground">Day {CHALLENGE.done} of {CHALLENGE.days}. Keep going.</p></div>
      </div>
      <ol className="my-4 grid min-h-0 flex-1 grid-cols-10 grid-rows-3 gap-1.5 sm:my-5 sm:gap-2" aria-label={`Example: ${CHALLENGE.done} of ${CHALLENGE.days} days done`}>
        {Array.from({ length: CHALLENGE.days }, (_, day) => (
          <li key={day} aria-hidden="true" className="relative min-h-0 overflow-hidden rounded-lg bg-secondary">
            {day < CHALLENGE.done && <motion.span className="absolute inset-0 grid place-items-center rounded-[inherit] bg-success text-success-foreground" initial={moving ? { scale: 0 } : false} animate={{ scale: 1 }} transition={{ delay: .3 + day * .045, type: "spring", stiffness: 420, damping: 22 }}><Check size={13} strokeWidth={3.5} /></motion.span>}
          </li>
        ))}
      </ol>
      <p className="flex items-center gap-3 border-t border-border pt-4 text-sm"><Award size={20} className="shrink-0 text-primary" />Finish it to earn a badge and XP.</p>
    </div>
  );
}

const OUT = [.16, 1, .3, 1] as const;
/** How much longer the full bar stays on screen, in steps, before the page moves on. */
const LAST_HOLD = .7;
const PLATE_GAP_MS = 650;

/**
 * Scrolling decides how many plates should be on the bar, and this loads them one at a time,
 * so a fast flick still plays every plate instead of jumping to the end.
 */
function usePlateQueue(active: boolean, count: number) {
  const track = useRef<HTMLElement>(null);
  const [target, setTarget] = useState(0);
  const [shown, setShown] = useState(0);
  const lastMove = useRef(0);
  const { scrollY } = useScroll();
  const distance = () => (track.current?.firstElementChild ? track.current.offsetHeight - (track.current.firstElementChild as HTMLElement).offsetHeight : 0);
  const top = () => (track.current ? track.current.getBoundingClientRect().top + window.scrollY : 0);
  const measure = () => {
    if (!active || distance() <= 0) return;
    const step = (window.scrollY - top()) / distance() * (count + LAST_HOLD);
    setTarget(Math.max(0, Math.min(count, Math.floor(step + .7))));
  };
  useMotionValueEvent(scrollY, "change", measure);
  // Rotating a phone or resizing the window moves the steps without a scroll.
  useEffect(() => {
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  });
  useEffect(measure, [active, count]);
  useEffect(() => {
    if (shown === target) return;
    const wait = Math.max(0, lastMove.current + (target > shown ? PLATE_GAP_MS : 260) - performance.now());
    const timer = window.setTimeout(() => { lastMove.current = performance.now(); setShown(value => value + Math.sign(target - value)); }, wait);
    return () => window.clearTimeout(timer);
  }, [shown, target]);
  const goTo = (step: number) => window.scrollTo({ top: top() + distance() * step / (count + LAST_HOLD), behavior: "smooth" });
  return { track, shown: Math.min(shown, count), goTo };
}

/** The pinned scene needs room for the bar and a card. */
const ROOMY = "(min-height: 500px)";

interface Stage { plate: Plate; title: string; desc: string; points: string[]; visual: (moving: boolean) => ReactNode }

export default function BarbellStory({ showNutrition, startTo, startLabel }: { showNutrition: boolean; startTo: string; startLabel: string }) {
  const moving = useLandingMotion();
  const fits = useMediaQuery(ROOMY);
  const stages: Stage[] = [
    {
      plate: { kg: 25, label: "TRAIN" }, title: "Walk in knowing exactly what to lift",
      desc: "Build your own workout plans, put them on your calendar and tick off every set. The rest timer starts itself.",
      points: ["Exercise library with form guides", "Workout planner and calendar", "Log sets with no signal, sync later"],
      visual: () => <SetLoggerDemo ctaTo={startTo} ctaLabel={startLabel} />,
    },
    ...(showNutrition ? [{
      plate: { kg: 20, label: "EAT" }, title: "Eat for the goal you picked",
      desc: "Your calorie target comes from your height, weight and activity, split into protein, carbs and fat.",
      points: ["Food search and barcode lookup", "Recipes with full macros", "Meal plans, grocery list and water"],
      visual: (on: boolean) => <MacroVisual moving={on} />,
    }] : []),
    {
      plate: { kg: 15, label: "TRACK" }, title: "Watch the line move",
      desc: "Weigh in, measure up and take progress photos. The charts show whether it's working.",
      points: ["Weight and body measurements", "Progress photos", "Training volume over time"],
      visual: on => <TrendVisual moving={on} />,
    },
    {
      plate: { kg: 10, label: "COMPETE" }, title: "Give yourself a reason to show up",
      desc: "Save your personal bests, take on a challenge and collect badges as you go.",
      points: ["Personal records", "30-day challenges", "Badges and XP"],
      visual: on => <ChallengeVisual moving={on} />,
    },
  ];
  const plates = stages.map(stage => stage.plate);

  const { track, shown, goTo } = usePlateQueue(moving && fits, stages.length);
  const weight = useSpring(BAR_KG, { stiffness: 90, damping: 20 });
  const weightText = useTransform(weight, value => Math.round(value));
  useEffect(() => {
    const target = loadedWeight(plates, shown);
    if (moving) weight.set(target); else weight.jump(target);
    // plates only change when the nutrition feature is switched on or off
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, moving, showNutrition, weight]);
  useEffect(() => { if (shown) new Image().src = nutritionImg; }, [shown]);

  const intro = <>
    <h2 className="landing-heading">One app carries the whole load</h2>
    <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground md:text-lg">Training, food, progress and motivation usually take four apps.{moving && fits && " Keep scrolling to load the bar."}</p>
  </>;
  const copy = ({ title, desc, points }: Stage) => <>
    <h3 className="landing-stage-title">{title}</h3>
    <p className="landing-stage-desc">{desc}</p>
    <ul className="landing-stage-points">{points.map(point => <li key={point} className="flex items-center gap-3"><Check size={18} strokeWidth={2.6} className="shrink-0 text-primary" />{point}</li>)}</ul>
  </>;

  // Reduced motion, or a screen too short to hold the scene: a plain list with the bar already loaded.
  if (!moving || !fits) return (
    <section id="features" className="scroll-mt-[72px] py-20 md:py-28">
      <div className="mx-auto max-w-6xl px-5 md:px-8">
        {intro}
        <Barbell plates={plates} loaded={stages.length} moving={false} className="mt-12 w-full" />
        <ol className="mt-14 space-y-20">{stages.map(stage => <li key={stage.plate.label} className="grid grid-cols-1 items-center gap-9 lg:grid-cols-2 lg:gap-20"><div>{copy(stage)}</div><div className="landing-slot h-[400px]"><div className="landing-slot-item">{stage.visual(false)}</div></div></li>)}</ol>
      </div>
    </section>
  );

  const active = stages[shown - 1];
  return (
    <section ref={track} id="features" className="landing-track" style={{ "--steps": stages.length + LAST_HOLD } as CSSProperties}>
      <div className="landing-scene">
        <div className="landing-rack">
          <p aria-hidden="true" className="landing-rack-weight"><motion.span>{weightText}</motion.span><small>kg</small></p>
          <div className="landing-rack-bar"><Barbell plates={plates} loaded={shown} moving bend={shown * .3} /></div>
        </div>

        <div className="landing-scene-body">
          {/* All the copy stays in the page for search engines and screen readers. Only its visibility changes. */}
          <motion.div className="landing-scene-intro" initial={false} animate={{ opacity: shown ? 0 : 1, y: shown ? -40 : 0 }} transition={{ duration: .4, ease: OUT }}>{intro}</motion.div>
          <ol className="landing-scene-copy">
            {stages.map((stage, index) => (
              <motion.li key={stage.plate.label} initial={false} animate={{ opacity: shown === index + 1 ? 1 : 0, y: shown === index + 1 ? 0 : shown > index + 1 ? -40 : 40 }} transition={{ duration: .5, ease: OUT, delay: shown === index + 1 ? .15 : 0 }}>{copy(stage)}</motion.li>
            ))}
          </ol>
          <div className="landing-slot">
            <AnimatePresence mode="popLayout" initial={false}>
              {active && <motion.div key={active.plate.label} className="landing-slot-item" initial={{ opacity: 0, x: 90, rotate: 3 }} animate={{ opacity: 1, x: 0, rotate: 0 }} exit={{ opacity: 0, x: -70, transition: { duration: .25 } }} transition={{ duration: .65, ease: OUT, delay: .15 }}>{active.visual(true)}</motion.div>}
            </AnimatePresence>
          </div>
        </div>

        <nav aria-label="Load the bar" className="landing-scene-rail">
          {stages.map(({ plate }, index) => (
            <button key={plate.label} type="button" onClick={() => goTo(index + 1)} aria-current={shown === index + 1 ? "step" : undefined} data-loaded={index < shown}>
              <span style={{ background: PLATE_FILL[plate.kg] }} />{plate.label.charAt(0) + plate.label.slice(1).toLowerCase()}
            </button>
          ))}
        </nav>
      </div>
    </section>
  );
}
