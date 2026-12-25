import type { UnitSystem } from "./units";
/** What someone is holding, and how its weight is really made up. Drives the picture, the hint and the size of a step. */
export type Gear = "barbell" | "ez" | "trap" | "smith" | "dumbbell" | "kettlebell" | "stack" | "machine" | "sled" | "ball" | "plate" | "band"
  | "ropes" | "skip" | "tyre" | "hammer" | "wheel" | "foam" | "gymball" | "bike" | "treadmill" | "stairs" | "elliptical" | "body";
export type Pose = "pushup" | "plank" | "squat" | "lunge" | "crunch" | "bridge" | "hang" | "pull" | "dip" | "jump" | "run" | "calf" | "press" | "curl" | "sideplank" | "reach" | "wallsit";
const POSES: [RegExp, Pose][] = [[/side (plank|bridge)(?! hip)/, "sideplank"], [/stretch|\bpose\b|\bdog\b/, "reach"], [/wall[- ]sit|march sit/, "wallsit"], [/push[- ]?up|bear crawl|inchworm|burpee/, "pushup"], [/plank|mountain climb|shoulder tap/, "plank"], [/(hanging|captain).*(raise|pike|hold)|toes to bar/, "hang"], [/pull[- ]?up|chin[- ]?up|body row|inverted row|muscle[- ]?up/, "pull"], [/\bdips?\b/, "dip"], [/bridge|hip (thrust|raise|lift)|back extension|hyperextension|superman/, "bridge"],
  [/crunch|sit[- ]?up|dead bug|twist|jackknife|v-(sit|up)|leg raise|flutter|toucher|air bike/, "crunch"], [/lunge|split squat|step[- ]?up/, "lunge"], [/calf|calves/, "calf"], [/run|high knee|skater|sprint|step touch|walk/, "run"], [/jump|jack|\bhop|star/, "jump"]];
/** Which small figure shows a body-weight exercise best. A squat stands in for anything unknown. */
export const poseFor = (name = ""): Pose => POSES.find(([test]) => test.test(name.toLowerCase()))?.[1] ?? "squat";

export function gearFor({ equipment = "", name = "" }: { equipment?: string; name?: string }): Gear {
  const gear = equipment.toLowerCase(), called = name.toLowerCase();
  if (/kettlebell/.test(gear)) return "kettlebell"; if (/dumb ?bell/.test(gear)) return "dumbbell"; if (/\bez\b/.test(gear)) return "ez"; if (/trap|hex/.test(gear)) return "trap"; if (/smith/.test(gear)) return "smith";
  // "Barbell" is what people pick for any bar, so the exercise's own name can be more exact.
  if (/bar ?bell/.test(gear)) return /\bez\b|\bcurl bar\b/.test(called) ? "ez" : /trap bar|hex bar/.test(called) ? "trap" : /smith/.test(called) ? "smith" : "barbell";
  if (/sled/.test(gear)) return "sled"; if (/medicine|slam/.test(gear)) return "ball"; if (/band/.test(gear)) return "band";
  if (/battle|battling/.test(`${gear} ${called}`)) return "ropes"; if (/^rope$|jump rope|skipping/.test(gear)) return /climb|stretch|pose/.test(called) ? "body" : "skip"; if (/ti?yre|tire/.test(gear)) return "tyre"; if (/hammer/.test(gear)) return "hammer";
  if (/wheel/.test(gear)) return "wheel"; if (/roller/.test(gear)) return "foam"; if (/(stability|bosu|exercise|gym) ball/.test(gear)) return "gymball"; if (/bike|bicycle|ergometer/.test(gear)) return "bike"; if (/treadmill/.test(`${gear} ${called}`)) return "treadmill"; if (/step ?mill|stair/.test(`${gear} ${called}`)) return "stairs"; if (/elliptical|skierg|cross trainer/.test(gear)) return "elliptical";
  if (/^$|body ?weight|^none$/.test(gear)) return "body"; if (/leverage/.test(gear)) return "machine";
  return /cable|machine|rope|leverage|assisted/.test(gear) ? "stack" : "plate";
}
/** Kit that is never loaded with a weight, but still worth seeing move. */
export const MOVING = new Set<Gear>(["ropes", "skip", "tyre", "hammer", "wheel", "foam", "gymball", "bike", "treadmill", "stairs", "elliptical", "body"]);
const KIT: Partial<Record<Gear, string>> = { body: "Just you", ropes: "Keep the waves going", skip: "Small, quick jumps", tyre: "Drive with your legs", hammer: "Swing from both sides", wheel: "Roll out slowly", foam: "Slow, steady pressure", gymball: "Keep your middle tight", bike: "Find your rhythm", treadmill: "Tall and relaxed", stairs: "Whole foot on each step", elliptical: "Smooth, even strides" };
/** One dumbbell or a pair. */
export const oneHanded = (name = "") => /one[- ]arm|single|goblet|concentration|pullover|alternat.*one|unilateral|kickback/i.test(name);

const PLATES: Record<UnitSystem, number[]> = { metric: [25, 20, 15, 10, 5, 2.5, 1.25], imperial: [45, 35, 25, 10, 5, 2.5] };
const BARS: Record<UnitSystem, Partial<Record<Gear, number>>> = { metric: { barbell: 20, ez: 10, trap: 25, smith: 0 }, imperial: { barbell: 45, ez: 25, trap: 55, smith: 0 } };
const BELLS: Record<UnitSystem, number[]> = { metric: [4, 6, 8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 44, 48], imperial: [9, 13, 18, 26, 35, 44, 53, 62, 70, 80, 88, 97, 106] };
export const barWeight = (gear: Gear, units: UnitSystem = "metric") => BARS[units][gear];

/** Fewest plates that add up to an amount, heaviest first. `short` is what they can't make up. */
export function plateList(amount: number, units: UnitSystem = "metric") {
  let left = amount; const plates: number[] = [];
  for (const plate of PLATES[units]) while (left >= plate - 1e-6 && plates.length < 24) { plates.push(plate); left -= plate; }
  return { plates, short: Math.round(left * 100) / 100 };
}
/** Plates for each end of a bar, or null when the weight is less than the bar itself. */
export function sidePlates(gear: Gear, total: number, units: UnitSystem = "metric") {
  const bar = barWeight(gear, units);
  if (bar === undefined || total < bar || total > 700) return null;
  const { plates, short } = plateList((total - bar) / 2, units);
  return { plates, short: Math.round(short * 200) / 100 };
}

/** The next weight up or down that you would find on the rack. */
export function nextWeight(gear: Gear, value: number, way: 1 | -1, units: UnitSystem = "metric"): number {
  if (gear === "kettlebell") { const bells = [0, ...BELLS[units]]; return way > 0 ? bells.find(bell => bell > value + .01) ?? value + 4 : [...bells].reverse().find(bell => bell < value - .01) ?? 0; }
  const bar = barWeight(gear, units);
  if (bar && way > 0 && value < bar) return bar; if (bar && way < 0 && value <= bar) return 0;
  const step = units === "imperial" ? (gear === "ball" ? 2 : gear === "stack" || gear === "machine" ? 10 : 5) : gear === "stack" || gear === "machine" || gear === "sled" ? 5 : gear === "ball" ? 1 : gear === "dumbbell" && (way > 0 ? value < 10 : value <= 10) ? 1 : 2.5;
  // Lands on the step's own marks, so 61 goes to 62.5 and not 63.5.
  const mark = value / step; return Math.max(0, Math.round((way > 0 ? Math.floor(mark + 1e-6) + 1 : Math.ceil(mark - 1e-6) - 1) * step * 100) / 100);
}

/** How to load it, in words. */
export function loadWords(gear: Gear, weight: number, units: UnitSystem, name = ""): { strong?: string; rest: string } {
  if (MOVING.has(gear)) return { rest: KIT[gear]! };
  const unit = units === "imperial" ? "lb" : "kg", bar = barWeight(gear, units);
  if (bar !== undefined) {
    const load = sidePlates(gear, weight, units), kind = gear === "ez" ? "EZ bar" : gear === "trap" ? "trap bar" : "bar";
    if (!load) return { rest: weight > 0 ? `The empty ${kind} is already about ${bar} ${unit}.` : `Set the total, ${kind} included.` };
    const missing = load.short > 0 ? `, ${load.short} ${unit} short` : "";
    if (!load.plates.length) return { rest: `${gear === "smith" ? weight > 0 ? "Smaller than the lightest plates" : "Set the plates. The bar isn't counted." : `Just the empty ${kind}`}${gear === "smith" ? "" : missing}` };
    return { strong: load.plates.join(" + "), rest: `on each side${missing}` };
  }
  if (!(weight > 0)) return { rest: { dumbbell: "Set the weight of one dumbbell.", kettlebell: "Pick your kettlebell.", stack: "Set where the pin goes.", machine: "Set the weight on the machine.", sled: "Set the plates on the sled.", ball: "Pick your ball.", band: "Set the pull, if your band says.", plate: "Set the weight you're adding." }[gear as "dumbbell"] };
  const strong = `${weight} ${unit}`;
  return gear === "dumbbell" ? { strong, rest: oneHanded(name) ? "in one hand" : "in each hand" } : gear === "kettlebell" ? { strong, rest: "kettlebell" } : gear === "stack" ? { strong, rest: "on the pin" } : gear === "machine" ? { strong, rest: "on the machine" } : gear === "sled" ? { strong: plateList(weight, units).plates.join(" + ") || strong, rest: "on the sled" }
    : gear === "ball" ? { strong, rest: "medicine ball" } : gear === "band" ? { strong, rest: "of pull" } : { strong, rest: "added" };
}
