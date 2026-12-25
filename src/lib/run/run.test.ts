import { poseOf } from "@/components/run/figure";
import { postsFor } from "@/components/run/scenery";
import { describe, expect, it } from "vitest";
import { decodeLine, decodeTrack, encodeLine, encodeTrack, fitTo, hideEnds, metresBetween, shapeOnly, simplify, sketch, type Place, type Point } from "./geo";
import { aheadOf, allBests, bestsOf, caloriesOf, climbOf, heat, lengthOf, medalsOf, monday, nameFor, newBests, showDistance, showPace, showTime, splitsOf, weekStreak, weeksOf, type RunSummary } from "./stats";
import { addFix, movingSeconds, newTracker, pause, resume, signalOf, speedNow, type Tracker } from "./tracker";

/** The same "random" every time, so a wobbly phone wobbles the same way in every test. */
const dice = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const HOME = { lat: -26.1076, lng: 28.0567 }, M = 1 / 111195, T0 = Date.parse("2026-12-25T05:30:00Z");
const at = (east: number, north: number): Place => ({ lat: HOME.lat + north * M, lng: HOME.lng + east * M / Math.cos(HOME.lat * Math.PI / 180) });
/** A steady lap of a park, seen by a phone that is `wobble` metres off. Wrong guesses drift, like real ones do. */
function lap(t: Tracker, { speed = 3, seconds = 600, wobble = 5, from = 0, start = T0, seed = 7, radius = 200, every = 1 } = {}) {
  const roll = dice(seed); let dx = 0, dy = 0;
  for (let s = 0; s <= seconds; s += every) {
    const angle = (from + s * speed) / radius; dx = dx * .9 + (roll() - .5) * wobble * .6; dy = dy * .9 + (roll() - .5) * wobble * .6;
    addFix(t, { ...at(radius * Math.sin(angle) + dx, radius * (1 - Math.cos(angle)) + dy), at: start + s * 1000, accuracy: Math.max(3, wobble) });
  }
}
const straight = (metres: number, seconds: number, height?: (d: number) => number): Point[] => Array.from({ length: metres / 10 + 1 }, (_, i) => ({ ...at(0, i * 10), d: i * 10, t: i * 10 / metres * seconds, ...(height ? { h: height(i * 10) } : {}) }));

describe("following someone", () => {
  it("measures a run to within three percent, on a clear day and between buildings", () => {
    for (const [wobble, seed] of [[3, 1], [5, 2], [8, 3], [12, 4]]) { const t = newTracker("run", T0); lap(t, { wobble, seed }); expect(t.distance / 1800, `${wobble} m`).toBeGreaterThan(.97); expect(t.distance / 1800, `${wobble} m`).toBeLessThan(1.035); }
    const walk = newTracker("walk", T0); lap(walk, { speed: 1.35, wobble: 5 }); expect(walk.distance / 810).toBeGreaterThan(.95); expect(walk.distance / 810).toBeLessThan(1.05);
    const slow = newTracker("run", T0); lap(slow, { every: 5 }); expect(slow.distance / 1800).toBeGreaterThan(.96);
  });
  it("doesn't count standing still, and stops the clock by itself", () => {
    const t = newTracker("run", T0); lap(t, { seconds: 60 }); const before = t.distance, roll = dice(9);
    for (let s = 61; s < 180; s++) addFix(t, { ...at(200 * Math.sin(180 / 200) + (roll() - .5) * 5, 200 * (1 - Math.cos(180 / 200)) + (roll() - .5) * 5), at: T0 + s * 1000, accuracy: 6 });
    expect(t.phase).toBe("waiting"); expect(t.distance - before).toBeLessThan(12); expect(movingSeconds(t, T0 + 180e3)).toBeLessThan(75);
    lap(t, { from: 180, start: T0 + 180e3, seconds: 60 }); expect(t.phase).toBe("going"); expect(t.distance).toBeGreaterThan(345); expect(movingSeconds(t, T0 + 240e3)).toBeGreaterThan(110); expect(movingSeconds(t, T0 + 240e3)).toBeLessThan(135);
    const keepGoing = newTracker("run", T0, false); lap(keepGoing, { seconds: 30 }); addFix(keepGoing, { ...at(200 * Math.sin(.45), 200 * (1 - Math.cos(.45))), at: T0 + 90e3, accuracy: 5 }); expect(keepGoing.phase).toBe("going");
  });
  it("ignores a wild jump, but believes it when the phone insists", () => {
    const t = newTracker("run", T0); lap(t, { seconds: 100 }); const before = t.distance; addFix(t, { ...at(4000, 4000), at: T0 + 101e3, accuracy: 10 }); expect(t.distance).toBe(before);
    lap(t, { from: 306, start: T0 + 102e3, seconds: 100 }); expect(t.distance).toBeGreaterThan(560); expect(t.distance).toBeLessThan(640); expect(t.breaks).toEqual([]);
    const moved = newTracker("run", T0); lap(moved, { seconds: 100 }); const was = moved.distance; for (let s = 0; s < 8; s++) addFix(moved, { ...at(5000 + s * 3, 5000), at: T0 + (101 + s) * 1000, accuracy: 6 }); expect(moved.distance - was).toBeLessThan(40); expect(moved.breaks).toHaveLength(1);
  });
  it("joins up a lost signal, and leaves out what happened during a pause", () => {
    const t = newTracker("run", T0); lap(t, { seconds: 100, radius: 2000 }); lap(t, { from: 780, start: T0 + 260e3, seconds: 100, radius: 2000 }); expect(t.distance).toBeGreaterThan(1030); expect(t.distance).toBeLessThan(1120); expect(t.bridged).toBeGreaterThan(150); expect(Math.round(movingSeconds(t, T0 + 360e3))).toBe(360);
    const p = newTracker("run", T0); lap(p, { seconds: 100 }); pause(p, T0 + 100e3); lap(p, { from: 300, start: T0 + 101e3, seconds: 200 }); expect(p.distance).toBeLessThan(320); resume(p, T0 + 400e3);
    lap(p, { from: 900, start: T0 + 401e3, seconds: 100 }); expect(p.distance).toBeGreaterThan(570); expect(p.distance).toBeLessThan(640); expect(Math.round(movingSeconds(p, T0 + 500e3))).toBe(200); expect(p.breaks).toHaveLength(1);
  });
  it("throws out bad signals and says how good the signal is", () => {
    const t = newTracker("run", T0); expect(signalOf(t, T0)).toBe("searching"); addFix(t, { ...HOME, at: T0 + 1000, accuracy: 900 }); expect(t.points).toEqual([]); expect(signalOf(t, T0 + 1000)).toBe("searching");
    addFix(t, { ...HOME, at: T0 + 2000, accuracy: 30 }); expect(signalOf(t, T0 + 2000)).toBe("weak"); addFix(t, { ...HOME, at: T0 + 3000, accuracy: 6 }); expect(signalOf(t, T0 + 3000)).toBe("good"); expect(signalOf(t, T0 + 30e3)).toBe("searching");
    expect(addFix(t, { ...HOME, at: T0 + 2500, accuracy: 6 })).toBe(false);
  });
  it("survives the phone's clock being set back", () => { const t = newTracker("run", T0); lap(t, { seconds: 100 }); lap(t, { from: 300, start: T0 - 3600e3, seconds: 100 }); expect(t.distance).toBeGreaterThan(560); expect(t.distance).toBeLessThan(630); expect(movingSeconds(t, T0 - 3500e3)).toBeGreaterThan(95); });
  it("marks out a plan without crowding it", () => {
    expect(postsFor(5, "").map(mark => mark.label)).toEqual(["1", "2", "3", "4"]); expect(postsFor(1, "")).toEqual([]); expect(postsFor(10, "").map(mark => mark.label)).toEqual(["2", "4", "6", "8"]); expect(postsFor(3.3, "").map(mark => mark.label)).toEqual(["1", "2"]);
    for (const size of [2, 4.4, 13.1, 21.1, 42.2, 100]) { const posts = postsFor(size, ""); expect(posts.length).toBeLessThan(6); expect(posts.every(post => post.at > 0 && post.at < 1)).toBe(true); }
  });
  it("draws someone who always has a foot on or above the ground", () => { for (const sport of ["run", "walk", "hike", "ride", "treadmill"] as const) for (let turn = 0; turn < 7; turn += .3) for (const effort of [0, .5, 1]) { const pose = poseOf(sport, turn, effort, effort ? 0 : 1), low = Math.max(...`${pose.leg}${pose.backLeg}`.match(/ -?[\d.]+/g)!.map(Number)); expect(low).toBeLessThanOrEqual(0); expect(low).toBeGreaterThan(sport === "ride" ? -14 : -8); expect(JSON.stringify(pose)).not.toMatch(/NaN|null/); } });
  it("knows how fast you are going now", () => { const t = newTracker("run", T0); expect(speedNow(t, T0)).toBeNull(); lap(t, { seconds: 120, wobble: 3 }); expect(speedNow(t, T0 + 120e3)).toBeGreaterThan(2.7); expect(speedNow(t, T0 + 120e3)).toBeLessThan(3.3); expect(speedNow(t, T0 + 150e3)).toBeNull(); });
  it("only keeps time on a treadmill", () => { const t = newTracker("treadmill", T0); addFix(t, { ...HOME, at: T0 + 1000, accuracy: 5 }); expect(t.points).toEqual([]); expect(movingSeconds(t, T0 + 90e3)).toBe(90); });
});

describe("the line", () => {
  it("packs small and comes back the same", () => {
    const points = straight(5000, 1500, d => 1500 + d / 100), text = encodeTrack(points), back = decodeTrack(text); expect(text.length).toBeLessThan(points.length * 11); expect(back).toHaveLength(points.length);
    expect(back[321]).toMatchObject({ d: 3210, t: 963, h: 1532 }); expect(metresBetween(back[321], points[321])).toBeLessThan(1); expect(decodeTrack("")).toEqual([]); expect(decodeTrack("x??")).toEqual([]);
    expect(decodeLine(encodeLine([HOME, at(100, 50)]))[1].lat).toBeCloseTo(at(100, 50).lat, 4); expect(decodeLine(encodeLine([{ lat: 38.5, lng: -120.2 }]))).toEqual([{ lat: 38.5, lng: -120.2 }]); expect(encodeLine([{ lat: 38.5, lng: -120.2 }, { lat: 40.7, lng: -120.95 }, { lat: 43.252, lng: -126.453 }])).toBe("_p~iF~ps|U_ulLnnqC_mqNvxq`@");
  });
  it("keeps the corners and drops the rest", () => { const corner = [...straight(500, 100), ...straight(500, 100).map(point => ({ ...point, lng: point.lng + point.d * M, lat: at(0, 500).lat }))]; expect(simplify(corner, 3)).toHaveLength(3); const t = newTracker("run", T0); lap(t, { seconds: 1200 }); expect(sketch(t.points, 60).length).toBeLessThanOrEqual(60); });
  it("hides where someone lives, on the way out, the way back and in between", () => {
    const line = [...Array.from({ length: 101 }, (_, i) => at(i * 10, 0)), ...Array.from({ length: 100 }, (_, i) => at(1000 - i * 10, 5))], hidden = hideEnds(line, 200);
    expect(hidden.length).toBeGreaterThan(100); expect(hidden.every(point => metresBetween(point, HOME) >= 200)).toBe(true); expect(hideEnds(line.slice(0, 15), 200)).toEqual([]);
    const past = [...line, ...line]; expect(hideEnds(past, 200).every(point => metresBetween(point, HOME) >= 200)).toBe(true);
  });
  it("can share a shape nobody can find on a map", () => { const line = straight(1000, 300), shape = shapeOnly(line); expect(Math.max(...shape.map(point => Math.abs(point.lat) + Math.abs(point.lng)))).toBeLessThan(.01); expect(lengthOf(shape)).toBeCloseTo(1000, -1); });
  it("draws inside its box, north up", () => { const drawn = fitTo([at(0, 0), at(100, 0), at(100, 50)], 200, 200, 10); expect(drawn[0][1]).toBeGreaterThan(drawn[2][1]); for (const [x, y] of drawn) { expect(x).toBeGreaterThanOrEqual(9.9); expect(x).toBeLessThanOrEqual(190.1); expect(y).toBeGreaterThanOrEqual(9.9); } expect(fitTo([], 10, 10, 1)).toEqual([]); });
});

const run = (id: string, days: number, distance: number, more: Partial<RunSummary> = {}): RunSummary => ({ id, sport: "run", name: id, at: T0 - days * 864e5, distance, seconds: distance / 3, climb: 0, kcal: null, source: "gps", line: "", bests: {}, note: "", feel: null, shoe: null, guide: null, bridged: 0, ...more });
describe("what it came to", () => {
  it("splits by kilometre with the last bit at the end", () => { const splits = splitsOf(straight(5420, 1626), 1000); expect(splits).toHaveLength(6); expect(splits[0].seconds).toBeCloseTo(300, 0); expect(splits[5].metres).toBe(420); expect(splits[5].seconds).toBeCloseTo(126, 0); expect(splitsOf(straight(5020, 1500), 1000)).toHaveLength(5); expect(splitsOf([], 1000)).toEqual([]); });
  it("finds the fastest stretch in the middle of a run", () => { const slow = straight(3000, 1200), points = [...slow, ...straight(1000, 240).slice(1).map(point => ({ ...point, d: point.d + 3000, t: point.t + 1200 })), ...straight(3000, 1200).slice(1).map(point => ({ ...point, d: point.d + 4000, t: point.t + 1440 }))]; const bests = bestsOf(points); expect(bests["1k"]).toBe(240); expect(bests["5k"]).toBe(1840); expect(bests["10k"]).toBeUndefined(); });
  it("counts a hill, not a wobble", () => { expect(climbOf(straight(2000, 600, d => d < 1000 ? d * .05 : 50 - (d - 1000) * .05))).toBeGreaterThan(44); const roll = dice(3); expect(climbOf(straight(3000, 900, () => 1500 + (roll() - .5) * 5))).toBeLessThan(8); });
  it("writes numbers the way runners read them", () => {
    expect([showTime(65), showTime(3725), showTime(0), showDistance(5429, "metric"), showDistance(1609.344, "imperial"), showDistance(999.9, "metric")]).toEqual(["1:05", "1:02:05", "0:00", "5.42", "1.00", "0.99"]);
    expect([showPace(1000 / 300, "metric"), showPace(1000 / 300, "imperial"), showPace(null, "metric"), showPace(.05, "metric"), showPace(10, "metric", "ride"), showPace(1000 / 299.7, "metric")]).toEqual(["5:00", "8:03", "–:––", "–:––", "36.0", "5:00"]);
  });
  it("knows whether you are beating your old self", () => { const ghost = straight(3000, 900); expect(aheadOf(ghost, 1000, 290)).toBeCloseTo(10, 0); expect(aheadOf(ghost, 1000, 320)).toBeCloseTo(-20, 0); expect(aheadOf(ghost, 4000, 900)).toBeNull(); });
  it("colours a steady run evenly and a mixed one fully", () => { const even = heat(straight(3000, 900)); expect(Math.max(...even.map(piece => piece.heat)) - Math.min(...even.map(piece => piece.heat))).toBeLessThan(.2); expect(even.at(-1)!.to).toBe(300); const points = [...straight(1000, 400), ...straight(1000, 200).slice(1).map(point => ({ ...point, d: point.d + 1000, t: point.t + 400 }))], mixed = heat(points); expect(mixed[0].heat).toBeLessThan(.15); expect(mixed.at(-1)!.heat).toBeGreaterThan(.85); });
  it("adds up weeks, streaks, bests and medals", () => {
    const runs = [run("a", 0, 5200, { bests: { "1k": 280, "5k": 1500 } }), run("b", 7, 4000, { bests: { "1k": 270 } }), run("c", 14, 10100, { bests: { "1k": 300, "5k": 1600 }, climb: 320 }), run("ride", 1, 40000, { sport: "ride" }), run("old", 40, 32000)];
    const weeks = weeksOf(runs, T0); expect(weeks).toHaveLength(8); expect(weeks.at(-1)).toMatchObject({ metres: 5200, runs: 1 }); expect(weekStreak(runs, T0)).toBe(3); expect(weekStreak(runs.slice(1, 3), T0)).toBe(2); expect(weekStreak([], T0)).toBe(0); expect(new Date(monday(T0)).getDay()).toBe(1);
    expect(allBests(runs).map(best => [best.id, best.run.id])).toEqual([["1k", "b"], ["5k", "a"]]); expect(newBests(runs[0], runs)).toEqual([{ id: "5k", label: "5 km", seconds: 1500, by: 100 }]); expect(newBests(runs[2], runs).map(best => best.by)).toEqual([null, null]);
    const medals = medalsOf(runs), got = medals.filter(medal => medal.at).map(medal => medal.id); expect(got).toEqual(expect.arrayContaining(["first", "5k", "10k", "half", "50", "climb"])); expect(got).not.toContain("full"); expect(got).not.toContain("100");
  });
  it("names itself and guesses what it burned", () => { expect(nameFor("run", new Date(2026, 11, 25, 6))).toBe("Morning run"); expect(nameFor("walk", new Date(2026, 11, 25, 18))).toBe("Evening walk"); expect(caloriesOf("run", 10000, 0, 70)).toBeGreaterThan(650); expect(caloriesOf("walk", 5000, 0, 70)).toBeLessThan(300); });
});
