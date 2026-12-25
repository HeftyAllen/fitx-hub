import type { Sport } from "@/lib/run/tracker";

/* The shape of the land for each way of going out. Everything is worked out for the size the card really is, so nothing stretches. */
export const SAMPLES = 72;
export type Layer = "far" | "mid" | "near";
const wave = (t: number, ...parts: [height: number, times: number, shift: number][]) => parts.reduce((sum, [height, times, shift]) => sum + height * (Math.sin(t * Math.PI * 2 * times + shift) + 1) / 2, 0);
const peaks = (t: number, ...list: [at: number, wide: number, high: number][]) => Math.max(...list.map(([at, wide, high]) => high * Math.max(0, 1 - Math.abs(t - at) / wide)));
/** Peaks of the mountains, so snow can sit on them. */
export const SUMMITS: [number, number, number][] = [[.34, .2, 66], [.55, .24, 104], [.78, .2, 80], [.97, .18, 94]];
const LAND: Record<Sport, Record<Layer, (t: number) => number>> = {
  run: { far: t => 66 + wave(t, [34, 1.1, .4], [12, 2.7, 2]), mid: t => 34 + wave(t, [22, 1.6, 2.2], [8, 3.3, .5]), near: t => wave(t, [15, 1.35, 3.6], [6, 2.9, 1]) },
  walk: { far: t => 52 + wave(t, [20, .9, 1], [6, 2.4, 0]), mid: t => 26 + wave(t, [9, 1.2, .8]), near: t => wave(t, [6, 1.1, 4]) },
  hike: { far: t => 44 + peaks(t, ...SUMMITS), mid: t => 26 + peaks(t, [.2, .24, 40], [.47, .2, 30], [.7, .22, 58], [1, .2, 44]), near: t => 42 * t * t * (3 - 2 * t) + wave(t, [8, 3.1, 4]) },
  ride: { far: t => 58 + wave(t, [38, .7, 5.2]), mid: t => 26 + wave(t, [34, .85, 1.7]), near: t => wave(t, [27, 1.05, 3.9]) },
  treadmill: { far: () => 0, mid: () => 0, near: () => 0 },
};
/** Space under the ground line, where the Go button stands and the distances are written. */
export const FLOOR = 74;
/** The ground is level under the button and only starts to roll after it. */
export function heightAt(sport: Sport, layer: Layer, x: number, width: number, height: number, from: number) {
  const t = x / Math.max(1, width), small = Math.min(1, height / 236), level = layer === "near" ? Math.min(1, Math.max(0, (x - from) / 90)) : 1; return height - FLOOR - LAND[sport][layer](t) * small * level * level * (3 - 2 * level);
}
export function ridge(sport: Sport, layer: Layer, width: number, height: number, from: number) {
  return Array.from({ length: SAMPLES + 1 }, (_, i) => { const x = i / SAMPLES * width; return `${i ? "L" : "M"}${x.toFixed(1)} ${heightAt(sport, layer, x, width, height, from).toFixed(1)}`; }).join("");
}
export type Hour = "dawn" | "day" | "dusk" | "night";
export const hourOf = (hour: number): Hour => hour < 5 || hour >= 20 ? "night" : hour < 8 ? "dawn" : hour < 17 ? "day" : "dusk";

/** What the ground says about the plan: a post for each part of the way, and what the flag at the end reads. */
export interface Course { marks: { at: number; label: string }[]; end: string; blocks?: { from: number; to: number; tone: string }[]; rival?: boolean; /** No end: out, turn around, and home. */ open?: boolean }
export function postsFor(size: number, unit: string): Course["marks"] {
  const step = [1, 2, 5, 10, 15, 20].find(step => size / step <= 5.2) ?? 25, marks: Course["marks"] = [];
  for (let at = step; at < size - step * .35; at += step) marks.push({ at: at / size, label: `${at}${unit}` }); return marks;
}
