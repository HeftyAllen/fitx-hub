import type { Sport } from "@/lib/run/tracker";

type XY = [number, number];
const RAD = Math.PI / 180, reach = ([x, y]: XY, length: number, angle: number): XY => [x + length * Math.sin(angle * RAD), y + length * Math.cos(angle * RAD)];
const line = (...points: XY[]) => points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
/** How each way of moving looks. Angles are degrees from straight down, forwards is positive. */
const GAIT: Record<Exclude<Sport, "ride">, { swing: number; ahead: number; knee: number; fold: number; arm: number; elbow: number; lean: number; lift: number }> = {
  run: { swing: 40, ahead: 12, knee: 14, fold: 84, arm: 42, elbow: 88, lean: 9, lift: 3.4 }, treadmill: { swing: 38, ahead: 11, knee: 14, fold: 80, arm: 40, elbow: 88, lean: 6, lift: 3 },
  walk: { swing: 23, ahead: 2, knee: 5, fold: 40, arm: 22, elbow: 20, lean: 2, lift: 0 }, hike: { swing: 25, ahead: 7, knee: 10, fold: 48, arm: 16, elbow: 52, lean: 11, lift: 0 } };
/** How far one full cycle of the legs carries the figure, so feet don't skate over the ground. */
export const STRIDE: Record<Sport, number> = { run: 92, walk: 48, hike: 46, ride: 120, treadmill: 92 };
/** How fast each one crosses the scene, in pixels a second. */
export const SPEED: Record<Sport, number> = { run: 118, walk: 54, hike: 48, ride: 175, treadmill: 118 };

export interface Pose { backArm: string; backLeg: string; body: string; leg: string; arm: string; head: XY; extra: string; wheel: number }
/** Where every limb is. Feet are at 0,0 and up is negative. `effort` goes from standing still (0) to full movement (1), and `joy` throws both arms up. */
export function poseOf(sport: Sport, phase: number, effort: number, joy = 0): Pose {
  if (sport === "ride") {
    // Hips stay on the saddle and the feet follow the pedals, so the knees are worked out from those two.
    const hip: XY = [-7, -39], crank: XY = [0, -13], shoulder: XY = [10, -56], grip: XY = [19, -38];
    const leg = (turn: number) => { const foot: XY = [crank[0] + 6.5 * Math.cos(turn), crank[1] + 6.5 * Math.sin(turn)], dx = foot[0] - hip[0], dy = foot[1] - hip[1], far = Math.min(31.5, Math.hypot(dx, dy)), up = Math.sqrt(Math.max(0, 256 - far * far / 4)), knee: XY = [hip[0] + dx / 2 + dy / Math.hypot(dx, dy) * up, hip[1] + dy / 2 - dx / Math.hypot(dx, dy) * up]; return line(hip, knee, foot); };
    return { backArm: "", backLeg: leg(phase + Math.PI), body: line(hip, shoulder), leg: leg(phase), arm: line(shoulder, [14, -45], grip), head: [16, -66], extra: "", wheel: phase * 57.3 * 1.6 };
  }
  const gait = GAIT[sport], sin = Math.sin(phase), mix = (still: number, moving: number) => still + (moving - still) * effort;
  const lean = gait.lean * effort, limb = (side: 1 | -1) => { const thigh = mix(side * 5, gait.ahead + gait.swing * sin * side), bend = mix(0, gait.knee + gait.fold * Math.max(0, Math.cos(phase) * side)); return [thigh, thigh - bend]; };
  const legs = ([1, -1] as const).map(side => { const [thigh, shin] = limb(side), knee = reach([0, 0], 15.5, thigh); return [[0, 0] as XY, knee, reach(knee, 15.5, shin)]; });
  // The lower foot is always the one on the ground.
  const hip: XY = [0, -Math.max(legs[0][2][1], legs[1][2][1]) - 3 - gait.lift * effort * Math.abs(Math.cos(phase))], shoulder: XY = reach(hip, -21, -lean), at = (points: XY[]) => line(...points.map(([x, y]): XY => [x + hip[0], y + hip[1]]));
  const arm = (side: 1 | -1) => { const low = mix(side * -6, lean - gait.arm * sin * side), upper = low + (side * 148 - low) * joy, elbow = reach(shoulder, 10.5, upper); return [shoulder, elbow, reach(elbow, 10.5, upper + mix(8, gait.elbow) * (1 - joy) + side * 14 * joy)]; };
  const near = arm(1), hand = near[2];
  return { backArm: line(...arm(-1)), backLeg: at(legs[1]), body: line(hip, shoulder), leg: at(legs[0]), arm: line(...near), head: reach(shoulder, -10.5, -lean * 1.4), wheel: 0,
    extra: sport === "hike" ? line(hand, [hand[0] + 5 + 4 * sin * effort, 0]) : "" };
}

/** Moves the limbs that are already on the page. Runs many times a second, so it leaves React out of it. */
export function strike(group: SVGGElement | null, sport: Sport, phase: number, effort: number, joy = 0) {
  if (!group) return; const pose = poseOf(sport, phase, effort, joy), set = (part: string, name: string, value: string) => group.querySelector(`[data-part="${part}"]`)?.setAttribute(name, value);
  for (const part of ["backArm", "backLeg", "body", "leg", "arm", "extra"] as const) set(part, "d", pose[part]);
  set("head", "cx", pose.head[0].toFixed(1)); set("head", "cy", pose.head[1].toFixed(1)); set("pack", "transform", `translate(${(pose.head[0] - 6).toFixed(1)} ${(pose.head[1] + 11).toFixed(1)}) rotate(${GAIT.hike.lean * effort})`);
  for (const wheel of ["wheelA", "wheelB"]) set(wheel, "transform", `translate(${wheel === "wheelA" ? -17 : 19} -12) rotate(${pose.wheel.toFixed(1)})`);
}
