import { EXTRA } from "./extra-exercises";
import { findMatches, finish, index, near, wordBook, wordsOf, type Indexed } from "./match";
import type { CatalogExercise } from "./training";

/** Everything the finder knows before it asks the exercise service: muscles in people's own words, and every exercise by name. */
export interface NameRow { name: string; part: string; gear: string; target: string }
export const OURS: CatalogExercise[] = Object.entries(EXTRA).map(([id, [name, bodyPart, target, equipment, steps]]) => ({ id: `fitx-${id}`, name, bodyPart, target, equipment, instructions: steps.split("|"), secondaryMuscles: [] }));

const HAMSTRINGS = /romanian|stiff[- ]leg|straight leg deadlift|good morning|leg curl|pull[- ]through|glute-?ham|hamstring|femoral|reverse hyper|kettlebell swing/, THIGHS = /squat|lunge|leg press|step-?up|leg extension/;
const PLYO = /\bjumps?\b|\bplyo\b|burpee|\bhops?\b|pogo|\bclap\b|\bbounds?\b|power skip|(ball|overhead|arm) slam|supine chest throw|drop push/, NOT_PLYO = /assisted/;
type Fits = (exercise: Pick<CatalogExercise, "name" | "target" | "bodyPart">) => boolean;
const upper = (test: Fits): Fits => exercise => exercise.bodyPart === "upper legs" && test(exercise);
export const isPlyometric = ({ name }: { name: string }) => PLYO.test(name.toLowerCase()) && !NOT_PLYO.test(name.toLowerCase());
/** `ask` is what to fetch, and `fits` narrows it. `whole` means the service's own group is already the right one. */
export interface Part { id: string; label: string; ask: ["part" | "name", string[]]; fits: Fits; also?: string; whole?: boolean }
const plain = (id: string, label: string, also?: string): Part => ({ id, label, also, whole: true, ask: ["part", [id]], fits: exercise => exercise.bodyPart === id });
export const PARTS: Part[] = [
  plain("chest", "Chest", "pecs"), plain("back", "Back", "lats"), plain("shoulders", "Shoulders", "delts"), plain("upper arms", "Upper arms", "arms"), plain("lower arms", "Forearms"), plain("waist", "Core", "abs stomach waist"),
  { id: "thighs", label: "Thighs", also: "quads legs", ask: ["part", ["upper legs"]], fits: upper(({ name, target }) => /quad|adductor|thigh|front of/.test(target) || THIGHS.test(name.toLowerCase())) },
  { id: "hamstrings", label: "Hamstrings", ask: ["part", ["upper legs"]], fits: upper(({ name, target }) => /hamstring|back of the thigh/.test(target) || HAMSTRINGS.test(name.toLowerCase())) },
  { id: "glutes", label: "Glutes", also: "bum butt hips", ask: ["part", ["upper legs"]], fits: upper(({ target }) => /glute|abductor/.test(target)) },
  plain("lower legs", "Calves"),
  { id: "plyo", label: "Plyometrics", also: "plyometric explosive", ask: ["name", ["jump", "burpee", "plyo", "slam", "clap", "skater"]], fits: isPlyometric },
  plain("cardio", "Cardio"), plain("neck", "Neck"),
  { id: "stretch", label: "Stretches", also: "stretching mobility", ask: ["name", ["stretch"]], fits: () => true },
];
export const partOf = (id: string) => PARTS.find(part => part.id === id);
/** Stretches go after the work, so a muscle opens on something to train. */
export const workFirst = <T extends { name: string }>(list: T[]) => { const rest = (item: T) => /stretch|\bpose\b/i.test(item.name) ? 1 : 0; return [...list].sort((a, b) => rest(a) - rest(b)); };
/** The muscle someone means by "hamstring" or "abs", once the word is as good as typed. */
export function partNamed(typed: string): Part | undefined {
  const [word, more] = wordsOf(typed); if (!word || more || word.length < 3) return undefined;
  const called = (part: Part) => [part.id.includes(" ") ? "" : part.id, ...wordsOf(part.label).slice(-1), ...wordsOf(part.also ?? "")].filter(Boolean), same = (name: string) => name === word || name === `${word}s` || `${name}s` === word;
  return PARTS.find(part => called(part).some(same)) ?? (word.length > 3 ? PARTS.find(part => called(part).some(name => name.startsWith(word) || (word.length > 5 && name.length > 5 && near(word, name)))) : undefined);
}

/** What most people train with, so the everyday version of an exercise comes first. */
const COMMON = new Set(["body weight", "barbell", "dumbbell"]);
const STAPLES = new Set(`barbell full squat;dumbbell goblet squat;barbell front squat;jump squat;barbell bench press;dumbbell bench press;barbell incline bench press;dumbbell incline bench press;barbell curl;dumbbell biceps curl;dumbbell hammer curl;ez barbell curl;barbell bent over row;dumbbell bent over row;dumbbell one arm bent-over row;cable seated row;barbell deadlift;barbell romanian deadlift;dumbbell romanian deadlift;push-up;pull-up;chin-up;walking lunge;dumbbell lunge;weighted front plank;sled 45в° leg press;lever leg extension;lever lying leg curl;lever seated leg curl;dumbbell lateral raise;dumbbell seated shoulder press;barbell seated overhead press;cable pulldown;triceps dip;cable pushdown;burpee;jump rope;mountain climber;hanging leg raise;russian twist;crunch floor;dumbbell fly;kettlebell swing;chest dip;barbell standing close grip military press;dumbbell shrug;barbell shrug;dumbbell squat;cable lat pulldown full range of motion;barbell glute bridge;low glute bridge on floor;lever standing calf raise;hyperextension;inverted row;cable standing fly;dumbbell step-up;barbell good morning;sled hack squat`.split(";"));
export interface NameBook { rows: Indexed<NameRow>[]; words: Map<string, number> }
let book: Promise<NameBook> | undefined;
/** Every exercise name, fetched once and kept by the browser, so suggestions never use up a search. */
export const exerciseNames = () => book ??= import("./exercise-names.json").then(({ default: file }) => makeBook([...OURS.map(({ name, bodyPart, equipment, target }) => ({ name, part: bodyPart, gear: equipment, target })),
  ...file.names.map(line => { const [name, part, gear, target] = line.split("|"); return { name, part: file.parts[+part], gear: file.gear[+gear], target: file.targets[+target] }; })])).catch(error => { book = undefined; throw error; });
export function makeBook(rows: NameRow[]): NameBook { const list = index(rows, row => row.name, row => (/\bv\. \d|\(.*\)|pov/.test(row.name) ? 0.6 : 0) + (STAPLES.has(row.name) ? -0.8 : 0) + (COMMON.has(row.gear) ? 0 : 0.3)); return { rows: list, words: wordBook(list) }; }
export const suggestExercises = (typed: string, names: NameBook | undefined, limit = 5) => names ? findMatches(typed, names.rows, limit, 0.05) : [];

/**
 * What to ask the service for, given what is typed so far. It is asked for one whole word, the rarest of them, and the
 * rest is narrowed down here: "dumbbell inc" and "incline dumbbell" share one search. Null means nothing would be found.
 */
export function searchFor(typed: string, names: NameBook): { ask: string; words: string[] } | null {
  const words = finish(typed, names.words); if (!words) return null;
  if (!names.rows.some(row => words.every(part => row.words.some(word => word.startsWith(part))))) return null;
  const often = (part: string) => names.rows.filter(row => row.text.includes(part)).length;
  return { ask: [...words].sort((a, b) => often(a) - often(b) || b.length - a.length).find(part => part.length > 2) ?? words.join(" "), words };
}
/** Whether a name has every one of these words. */
export const hasWords = (name: string, words: string[]) => { const own = wordsOf(name); return words.every(part => own.some(word => word.startsWith(part))); };
/** The service's names carry a few notes and a stray letter that nobody needs to read. */
export const tidy = (name: string) => name.replace(/\s*\((fe)?male\)/g, "").replace("в°", "°");
