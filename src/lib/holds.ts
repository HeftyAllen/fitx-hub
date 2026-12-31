/** Which exercises are held or kept going for a time, and which of those are done one side at a time. */
type Named = { name?: string; equipment?: string };

const STRETCH = /stretch|\bpose\b|facing dog|child'?s pose|^one arm against wall/, NOT_STRETCH = /outstretch|lunge$|press|curl|raise|squat(?!.*stretch)/;
const HOLD = /\bplank\b|planche|side bridge|^(weighted |assisted )?(front|back) lever$|^(human )?flag$|\b[lv][- ]sit\b(?!.*(up|curl|raise|bosu))|handstand|wall[- ]sit|march sit|hollow (body )?hold|dead hang|^isometric (?!wipers)|\bhold\b|balance board/;
/** A plank with something added is counted, not held. */
const COUNTED = /push[- ]?up|twist|adduction|abduction|\btap|\bjack|leg lift|\brow\b|\breach|walk|to (side )?plank|rear fly|\breps\b|raise|\bpress\b|pull[- ]?up|crunch|dip\b/;
const GOING = /^(run|jog)(\b|ging\b)|stride run|^push to run|^wheel run|treadmill|high knee against|jump(ing)? rope|skipping|battling rope|battle rope|stepmill|elliptical|stationary bike|skierg|hands bike|\bsprints?\b(?! lunge)|^(brisk )?walk(ing)?$/;
const SIDES = /\bside\b|lateral|calf|calves|hamstring|quad|hip flexor|glute|piriformis|perone|tibialis|adductor|rear deltoid|triceps|neck|runner|world'?s? greatest|big toe|one (arm|leg)|single|iron cross|wrist|pigeon|figure|lat stretch|hip (lat )?stretch|chair leg|cross[- ]body/;
const BOTH = /seated hamstring stretch|both|two (arm|leg)|double/;

export interface Timing { seconds: number; sides: boolean; stretch: boolean }
/** How an exercise is timed, or null when it is counted. */
export function timingFor({ name = "", equipment = "" }: Named): Timing | null {
  const called = name.trim().toLowerCase(), gear = equipment.toLowerCase();
  if (STRETCH.test(called) && !NOT_STRETCH.test(called)) return { seconds: 30, sides: SIDES.test(called) && !BOTH.test(called), stretch: true };
  if (HOLD.test(called) && !COUNTED.test(called)) return { seconds: 30, sides: /\bside\b|one (arm|leg)|single/.test(called), stretch: false };
  if (GOING.test(called) || /^(stationary bike|treadmill|elliptical machine|stepmill machine|skierg machine|upper body ergometer|battle ropes)$/.test(gear)) return { seconds: 60, sides: false, stretch: false };
  return null;
}

type Countable = Named & { reps?: number; timed?: boolean; sides?: boolean };
/**
 * Fills in the timing nobody has chosen yet, so plans made before Kilojoy could time a hold work too. `timed: false` is
 * a choice and is left alone. A small number was a count of reps, and a big one was already meant as seconds.
 */
export function withTiming<T extends Countable>(exercise: T): T {
  if (exercise.timed === false || (exercise.timed && exercise.sides !== undefined)) return exercise;
  const found = timingFor(exercise);
  if (exercise.timed) return found?.sides ? { ...exercise, sides: true } : exercise;
  if (!found) return exercise;
  return { ...exercise, timed: true, reps: (exercise.reps ?? 0) > 20 ? exercise.reps : found.seconds, ...(found.sides ? { sides: true } : {}) };
}
/** Swaps between counting and timing, with a sensible number to start from. */
export const countBy = (exercise: Countable, timed: boolean): { timed: boolean; reps: number; sides?: boolean } =>
  timed ? { timed, reps: timingFor(exercise)?.seconds ?? 30, sides: timingFor(exercise)?.sides ?? false } : { timed, reps: 10, sides: false };

/** Time to change over between the left and the right side. */
export const SWITCH = 5;
export interface Hold { startsAt: number; total: number; sides?: boolean }
export type HoldPhase = "ready" | "hold" | "switch" | "done";
/** Where a timed set is right now. Worked out from the clock alone, so a sleeping phone picks up in the right place. */
export function holdAt({ startsAt, total, sides }: Hold, time: number): { phase: HoldPhase; right: boolean; left: number; held: number } {
  let t = (time - startsAt) / 1000;
  if (t < 0) return { phase: "ready", right: false, left: Math.ceil(-t), held: 0 };
  if (t < total) return { phase: "hold", right: false, left: Math.ceil(total - t), held: sides ? Math.round(Math.floor(t) / 2) : Math.floor(t) };
  if (!sides) return { phase: "done", right: false, left: 0, held: total };
  t -= total; if (t < SWITCH) return { phase: "switch", right: true, left: Math.ceil(SWITCH - t), held: Math.round(total / 2) };
  t -= SWITCH; if (t < total) return { phase: "hold", right: true, left: Math.ceil(total - t), held: Math.round((total + Math.floor(t)) / 2) };
  return { phase: "done", right: true, left: 0, held: total };
}
