/** Sessions that tell you what to do and when. Each step ends by itself, after a time or a distance. */
export type StepKind = "warm" | "easy" | "run" | "fast" | "walk" | "cool";
export interface Step { kind: StepKind; seconds?: number; metres?: number }
export interface Guide { id: string; name: string; about: string; effort: 1 | 2 | 3; sport: "run" | "walk"; steps: Step[]; /** Which rung of the way to 5 km it is. */ rung?: number }

const MIN = 60, s = (kind: StepKind, seconds: number): Step => ({ kind, seconds }), m = (kind: StepKind, metres: number): Step => ({ kind, metres });
const times = (count: number, ...steps: Step[]): Step[] => Array.from({ length: count }, () => steps).flat();
/** The last rest before the cool down is left out, because walking into a walk is just a longer walk. */
const sets = (count: number, work: Step, rest: Step) => times(count, work, rest).slice(0, -1);
const ladder = (rung: number, name: string, about: string, steps: Step[]): Guide => ({ id: `first5-${rung}`, rung, name, about, effort: rung < 4 ? 1 : 2, sport: "run", steps: [s("walk", 5 * MIN), ...steps, s("cool", 5 * MIN)] });

/** From the couch to 5 km. Every rung is done as often as it takes, so nobody falls behind a calendar. */
export const LADDER: Guide[] = [
  ladder(1, "One minute at a time", "Eight short runs with plenty of walking between", sets(8, s("run", 60), s("walk", 90))),
  ladder(2, "Two whole minutes", "Six runs of two minutes. You'll be surprised", sets(6, s("run", 2 * MIN), s("walk", 2 * MIN))),
  ladder(3, "Finding your rhythm", "Three minutes on, ninety seconds off", sets(5, s("run", 3 * MIN), s("walk", 90))),
  ladder(4, "Five and counting", "Four runs of five minutes", sets(4, s("run", 5 * MIN), s("walk", 2 * MIN))),
  ladder(5, "Eight, eight, eight", "Three longer runs with a breather in between", sets(3, s("run", 8 * MIN), s("walk", 2 * MIN))),
  ladder(6, "Two halves", "Twelve minutes, a short walk, twelve more", sets(2, s("run", 12 * MIN), s("walk", 2 * MIN))),
  ladder(7, "Twenty without stopping", "One run. Slower than you think you need to", [s("run", 20 * MIN)]),
  ladder(8, "Your first 5", "All of it. Take your time and enjoy the last kilometre", [m("run", 5000)]),
];
export const GUIDES: Guide[] = [
  { id: "easy-30", name: "Easy half hour", about: "Slow enough to chat. Most of your running should feel like this", effort: 1, sport: "run", steps: [s("warm", 5 * MIN), s("easy", 25 * MIN)] },
  { id: "quarters", name: "Quick quarters", about: "Six times 400 m with an easy jog between", effort: 3, sport: "run", steps: [s("warm", 10 * MIN), ...sets(6, m("fast", 400), s("easy", 90)), s("cool", 5 * MIN)] },
  { id: "pyramid", name: "The pyramid", about: "One, two, three, two, one minute, fast. Then you're over the top", effort: 2, sport: "run", steps: [s("warm", 8 * MIN), s("fast", 60), s("easy", 60), s("fast", 120), s("easy", 120), s("fast", 180), s("easy", 120), s("fast", 120), s("easy", 60), s("fast", 60), s("cool", 5 * MIN)] },
  { id: "tempo", name: "Comfortably hard", about: "Twenty minutes at a pace where talking stops being fun", effort: 3, sport: "run", steps: [s("warm", 10 * MIN), s("fast", 20 * MIN), s("cool", 5 * MIN)] },
  { id: "hills", name: "Find a hill", about: "Eight times half a minute up, walk back down", effort: 3, sport: "run", steps: [s("warm", 10 * MIN), ...sets(8, s("fast", 30), s("walk", 90)), s("cool", 5 * MIN)] },
  { id: "walk-30", name: "Brisk walk", about: "Half an hour with five faster stretches in it", effort: 1, sport: "walk", steps: [s("warm", 5 * MIN), ...sets(5, s("fast", 2 * MIN), s("easy", 2 * MIN)), s("cool", 5 * MIN)] },
];
export const guideOf = (id?: string | null) => id ? [...LADDER, ...GUIDES].find(guide => guide.id === id) : undefined;
export const STEP: Record<StepKind, { label: string; tone: "blue" | "mint" | "amber" | "rose" }> = { warm: { label: "Warm up", tone: "blue" }, easy: { label: "Easy", tone: "mint" }, run: { label: "Run", tone: "mint" }, fast: { label: "Fast", tone: "rose" }, walk: { label: "Walk", tone: "blue" }, cool: { label: "Cool down", tone: "blue" } };

/** About how long it takes, with distances at an easy six minutes a kilometre. */
export const guideMinutes = (guide: Guide) => Math.round(guide.steps.reduce((sum, step) => sum + (step.seconds ?? step.metres! * .36 * (step.kind === "run" ? 1.2 : 1)), 0) / 60);
export interface Place { index: number; step: Step; /** Seconds or metres still to go in this step. */ left: number; part: number; done: boolean }
/** Which step someone is in. `marks` holds the moving time and distance at which each step so far began. */
export function stepAt(guide: Guide, marks: { t: number; d: number }[], seconds: number, metres: number): Place {
  const index = Math.min(marks.length - 1, guide.steps.length - 1), step = guide.steps[index], began = marks[index], size = step.seconds ?? step.metres!, went = step.seconds ? seconds - began.t : metres - began.d;
  return { index, step, left: Math.max(0, size - went), part: Math.min(1, went / size), done: went >= size };
}
/** The next rung to try: the first one that hasn't been finished yet. */
export const nextRung = (finished: Set<string>) => LADDER.find(guide => !finished.has(guide.id)) ?? null;
