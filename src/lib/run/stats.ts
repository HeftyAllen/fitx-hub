import type { UnitSystem } from "@/lib/units";
import { metresBetween, type Point } from "./geo";
import type { Sport } from "./tracker";

export const MILE = 1609.344;
export const unitMetres = (units: UnitSystem) => units === "imperial" ? MILE : 1000;
export const unitName = (units: UnitSystem) => units === "imperial" ? "mi" : "km";
export const SPORTS: Record<Sport, { label: string; noun: string; verb: string; past: string }> = {
  run: { label: "Run", noun: "run", verb: "running", past: "Went for a run" }, walk: { label: "Walk", noun: "walk", verb: "walking", past: "Went for a walk" }, hike: { label: "Hike", noun: "hike", verb: "hiking", past: "Went on a hike" },
  ride: { label: "Ride", noun: "ride", verb: "riding", past: "Went for a ride" }, treadmill: { label: "Indoors", noun: "treadmill run", verb: "on the treadmill", past: "Ran on a treadmill" },
};
export const isSport = (value: unknown): value is Sport => typeof value === "string" && value in SPORTS;

/* ---------------------------------------------------------------- how numbers are written */
export const showDistance = (metres: number, units: UnitSystem, digits = 2) => (Math.floor(metres / unitMetres(units) * 10 ** digits + 1e-6) / 10 ** digits).toFixed(digits);
/** 24:06, or 1:04:06 once it passes an hour. */
export function showTime(seconds: number) {
  const s = Math.max(0, Math.round(seconds)), hours = Math.floor(s / 3600), minutes = Math.floor(s % 3600 / 60), rest = String(s % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}
/** Minutes for one kilometre or mile, except on a bike, where people think in speed. */
export function showPace(metresPerSecond: number | null | undefined, units: UnitSystem, sport: Sport = "run") {
  if (!metresPerSecond || metresPerSecond < .2) return sport === "ride" ? "0.0" : "–:––";
  if (sport === "ride") return (metresPerSecond * 3600 / unitMetres(units)).toFixed(1);
  const each = Math.round(unitMetres(units) / metresPerSecond); return each > 3599 ? "–:––" : `${Math.floor(each / 60)}:${String(each % 60).padStart(2, "0")}`;
}
export const paceUnit = (units: UnitSystem, sport: Sport = "run") => sport === "ride" ? units === "imperial" ? "mph" : "km/h" : `/${unitName(units)}`;

/* ---------------------------------------------------------------- reading a finished line */
/** The value halfway along, a third along, or wherever it falls between two points. */
function between(points: Point[], by: "t" | "d", want: number, get: "t" | "d") {
  if (!points.length) return 0; let low = 0, high = points.length - 1;
  if (want <= points[0][by]) return points[0][get]; if (want >= points[high][by]) return points[high][get];
  while (high - low > 1) { const mid = (low + high) >> 1; if (points[mid][by] < want) low = mid; else high = mid; }
  const a = points[low], b = points[high], gap = b[by] - a[by]; return gap ? a[get] + (b[get] - a[get]) * (want - a[by]) / gap : a[get];
}
export const timeAt = (points: Point[], metres: number) => between(points, "d", metres, "t");
export const distanceAt = (points: Point[], seconds: number) => between(points, "t", seconds, "d");

export interface Split { metres: number; seconds: number; climb: number | null }
/** One for every whole kilometre or mile, and what was left over at the end. */
export function splitsOf(points: Point[], each: number): Split[] {
  const total = points.at(-1)?.d ?? 0, end = points.at(-1)?.t ?? 0, out: Split[] = [], high = points.some(point => point.h !== undefined);
  for (let from = 0; from < total - 1; from += each) {
    const to = Math.min(from + each, total); if (to - from < each * .1 && out.length) break;
    out.push({ metres: to - from, seconds: (to === total ? end : timeAt(points, to)) - timeAt(points, from), climb: high ? climbOf(points.filter(point => point.d >= from - 1 && point.d <= to + 1)) : null });
  }
  return out;
}
/** Metres climbed. Phones wobble by several metres standing still, so small ups and downs are ignored. */
export function climbOf(points: Point[]) {
  const heights = points.flatMap(point => point.h === undefined ? [] : [{ d: point.d, h: point.h }]); if (heights.length < 4) return 0;
  const smooth = heights.map((point, i) => { let sum = 0, n = 0; for (let j = i; j >= 0 && point.d - heights[j].d <= 40; j--) { sum += heights[j].h; n++; } for (let j = i + 1; j < heights.length && heights[j].d - point.d <= 40; j++) { sum += heights[j].h; n++; } return sum / n; });
  let low = smooth[0], up = 0, top = smooth[0];
  for (const h of smooth) { if (h > top) top = h; if (h < low && top - low < 3) { low = top = h; } if (top - h > 3) { if (top - low >= 3) up += top - low; low = top = h; } }
  return Math.round(up + (top - low >= 3 ? top - low : 0));
}

export const BESTS: [id: string, label: string, metres: number][] = [["1k", "1 km", 1000], ["mile", "1 mile", MILE], ["5k", "5 km", 5000], ["10k", "10 km", 10000], ["half", "Half marathon", 21097.5], ["full", "Marathon", 42195]];
export type Bests = Record<string, number>;
/** The fastest stretch of each length anywhere in the run, not only from the start. */
export function bestsOf(points: Point[]): Bests {
  const total = points.at(-1)?.d ?? 0, out: Bests = {};
  for (const [id, , metres] of BESTS) {
    if (total < metres) continue; let best = Infinity;
    for (const point of points) { if (point.d + metres > total + .5) break; best = Math.min(best, timeAt(points, point.d + metres) - point.t); }
    if (Number.isFinite(best) && best > 0) out[id] = Math.round(best);
  }
  return out;
}
/** About what it burned. Uses body weight, distance and climbing. Good to about a fifth, like any app without a heart-rate strap. */
export function caloriesOf(sport: Sport, metres: number, climb: number, kg: number) {
  const each = { run: 1.03, treadmill: .98, walk: .73, hike: .8, ride: .32 }[sport]; return Math.round(kg * (metres / 1000 * each + climb * .0065));
}
/** Evening runs are called that, so nobody has to think of a name with a red face. */
export function nameFor(sport: Sport, at: Date) {
  const hour = at.getHours(), part = hour < 4 ? "Night" : hour < 9 ? "Morning" : hour < 12 ? "Late morning" : hour < 14 ? "Lunch" : hour < 17 ? "Afternoon" : hour < 21 ? "Evening" : "Night"; return `${part} ${SPORTS[sport].noun}`;
}
/** Seconds ahead of the other run at this distance. Below zero is behind. */
export const aheadOf = (ghost: Point[], metres: number, seconds: number) => (ghost.at(-1)?.d ?? 0) >= metres ? timeAt(ghost, metres) - seconds : null;
/** How fast each stretch of the line was, from 0 (slowest) to 1 (fastest), for colouring it in. */
export function heat(points: Point[], pieces = 48): { from: number; to: number; heat: number }[] {
  const total = points.at(-1)?.d ?? 0; if (points.length < 3 || total < 50) return [];
  const count = Math.min(pieces, Math.floor(points.length / 2), Math.floor(total / 25)) || 1, each = total / count;
  const speeds = Array.from({ length: count }, (_, i) => { const seconds = timeAt(points, (i + 1) * each) - timeAt(points, i * each); return seconds > 0 ? each / seconds : 0; }), order = [...speeds].sort((a, b) => a - b), low = order[Math.floor(count * .08)], high = order[Math.min(count - 1, Math.ceil(count * .92))];
  // A steady run is one colour. Tiny differences aren't stretched into a rainbow.
  const range = Math.max(high - low, (high + low) / 2 * .12), base = (high + low) / 2 - range / 2; let index = 0;
  return speeds.map((speed, i) => { const from = index; while (index < points.length - 1 && points[index].d < (i + 1) * each) index++; if (i === count - 1) index = points.length - 1; return { from, to: index, heat: Math.max(0, Math.min(1, (speed - base) / range)) }; });
}

/* ---------------------------------------------------------------- everything so far */
export interface RunSummary {
  id: string; sport: Sport; name: string; at: number; distance: number; seconds: number; climb: number; kcal: number | null; source: "gps" | "typed" | "file";
  /** A light drawing of the route for lists. The full line lives in its own record. */
  line: string; bests: Bests; note: string; feel: number | null; shoe: string | null; guide: string | null; bridged: number;
}
export const monday = (at: number, back = 0) => { const day = new Date(at); day.setHours(0, 0, 0, 0); day.setDate(day.getDate() - (day.getDay() + 6) % 7 - back * 7); return day.getTime(); };
/** On foot only: a bike would make every other week look like a rest week. */
export const onFoot = (run: Pick<RunSummary, "sport">) => run.sport !== "ride";
export const weeksOf = (runs: RunSummary[], now: number, count = 8) => Array.from({ length: count }, (_, i) => { const from = monday(now, count - 1 - i), to = monday(now, count - 2 - i), mine = runs.filter(run => onFoot(run) && run.at >= from && run.at < to); return { from, metres: mine.reduce((sum, run) => sum + run.distance, 0), runs: mine.length }; });
/** Weeks in a row with at least one outing. This week only counts once it has one, and never breaks the chain while it is still going. */
export function weekStreak(runs: Pick<RunSummary, "at">[], now: number) {
  const weeks = new Set(runs.map(run => monday(run.at))); let back = weeks.has(monday(now)) ? 0 : 1, count = 0; while (weeks.has(monday(now, back))) { count++; back++; } return count;
}
/** The best of each length over all runs, and which run it was. */
export function allBests(runs: RunSummary[]) {
  return BESTS.flatMap(([id, label, metres]) => { const top = runs.filter(run => run.sport === "run" && run.bests[id]).sort((a, b) => a.bests[id] - b.bests[id])[0]; return top ? [{ id, label, metres, seconds: top.bests[id], run: top }] : []; });
}
/** What this run beat, compared with the ones before it. A first time over a distance counts too. */
export function newBests(run: RunSummary, all: RunSummary[]) {
  if (run.sport !== "run") return []; const before = all.filter(item => item.id !== run.id && item.sport === "run" && item.at < run.at);
  return BESTS.flatMap(([id, label]) => { if (!run.bests[id]) return []; const was = Math.min(...before.flatMap(item => item.bests[id] ?? [])); return run.bests[id] < was ? [{ id, label, seconds: run.bests[id], by: Number.isFinite(was) ? was - run.bests[id] : null }] : []; });
}
export interface Medal { id: string; title: string; how: string; at: number | null }
export function medalsOf(runs: RunSummary[]): Medal[] {
  const old = [...runs].filter(onFoot).sort((a, b) => a.at - b.at); let total = 0; const passed = new Map<number, number>(); for (const run of old) { total += run.distance; for (const mark of [50, 100, 250, 500, 1000]) if (total >= mark * 1000 && !passed.has(mark)) passed.set(mark, run.at); }
  const first = (test: (run: RunSummary) => boolean) => old.find(test)?.at ?? null, climbed = [...runs].sort((a, b) => a.at - b.at).find(run => run.climb >= 300)?.at ?? null;
  const early = first(run => new Date(run.at).getHours() < 6 && new Date(run.at).getHours() >= 3);
  return [{ id: "first", title: "Out the door", how: "Finish your first one", at: old[0]?.at ?? null }, { id: "5k", title: "First 5", how: "Go 5 km in one go", at: first(run => run.distance >= 5000) }, { id: "10k", title: "Double digits", how: "Go 10 km in one go", at: first(run => run.distance >= 10000) }, { id: "half", title: "Halfway there", how: "Go 21.1 km in one go", at: first(run => run.distance >= 21097) }, { id: "full", title: "The big one", how: "Go 42.2 km in one go", at: first(run => run.distance >= 42195) },
    { id: "50", title: "50 down", how: "50 km altogether", at: passed.get(50) ?? null }, { id: "100", title: "Triple figures", how: "100 km altogether", at: passed.get(100) ?? null }, { id: "500", title: "Nearly Durban", how: "500 km altogether. From Joburg that leaves 70 to the sea", at: passed.get(500) ?? null }, { id: "climb", title: "Hill eater", how: "Climb 300 m in one go", at: climbed }, { id: "early", title: "Beat the sun", how: "Start before six in the morning", at: early }];
}
export const lengthOf = (line: { lat: number; lng: number }[]) => line.reduce((sum, point, i) => i ? sum + metresBetween(line[i - 1], point) : 0, 0);
