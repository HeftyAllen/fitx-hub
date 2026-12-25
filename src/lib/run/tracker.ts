import { metresBetween, type Place, type Point } from "./geo";

export type Sport = "run" | "walk" | "hike" | "ride" | "treadmill";
export interface Fix extends Place { at: number; accuracy: number; altitude?: number | null }
/** Running, stopped by the person, or standing still by itself (a robot, a gate, a dog). */
export type Phase = "going" | "paused" | "waiting";
export interface Tracker {
  sport: Sport; auto: boolean; phase: Phase; startedAt: number;
  /** Moving time already counted, and since when it is counting again. Clocks, not ticks, so a sleeping phone loses nothing. */
  banked: number; since: number | null;
  points: Point[]; /** Where the line starts again after a stop. */ breaks: number[]; distance: number;
  /** Seconds without a signal that were joined up with a straight line. */
  bridged: number;
  here: Place | null; accuracy: number | null; heardAt: number; keptAt: number; blur: number; strange: number; restart: boolean;
}
/** Faster than this isn't a person doing this sport, it is the phone guessing. Metres a second. */
const TOP: Record<Sport, number> = { run: 9.5, walk: 5, hike: 5, ride: 28, treadmill: 0 }, WANDER: Record<Sport, number> = { run: 3, walk: 1.6, hike: 1.6, ride: 8, treadmill: 0 };
const GOOD_ENOUGH = 45, STILL = 12_000, SILENT = 20_000;

export const newTracker = (sport: Sport, now: number, auto = true): Tracker => ({ sport, auto: auto && sport !== "treadmill", phase: "going", startedAt: now, banked: 0, since: now, points: [], breaks: [], distance: 0, bridged: 0, here: null, accuracy: null, heardAt: 0, keptAt: now, blur: 0, strange: 0, restart: false });
/** Seconds spent moving. */
export const movingSeconds = (t: Tracker, now: number) => Math.max(0, (t.banked + (t.since === null ? 0 : now - t.since)) / 1000);
const stopClock = (t: Tracker, at: number) => { if (t.since !== null) t.banked += Math.max(0, at - t.since); t.since = null; };

export function pause(t: Tracker, now: number) { stopClock(t, now); t.phase = "paused"; }
/** The line starts afresh from wherever the person is now, so a drive to the next trail isn't a very fast run. */
export function resume(t: Tracker, now: number) { if (t.phase !== "paused") return; t.phase = "going"; t.since = now; t.keptAt = now; t.heardAt = Math.min(t.heardAt, now); t.restart = true; t.here = null; }

/** Takes in one position. Changes the tracker, and says whether the line grew. */
export function addFix(t: Tracker, fix: Fix): boolean {
  // The phone's clock was set back, as it is when it finds a network. Count from the new time instead of waiting for the old one.
  if (fix.at < t.heardAt - 5000) { if (t.since !== null) t.since = fix.at; t.heardAt = t.keptAt = fix.at - 1; }
  if (t.sport === "treadmill" || fix.at <= t.heardAt || !Number.isFinite(fix.lat) || !Number.isFinite(fix.lng)) return false;
  const quiet = fix.at - t.heardAt; t.heardAt = fix.at; t.accuracy = fix.accuracy;
  if (fix.accuracy > GOOD_ENOUGH) return false;
  // A position is a guess with a size. New guesses pull the dot over by how much better they are than the last one.
  if (!t.here || quiet > SILENT) { t.here = { lat: fix.lat, lng: fix.lng }; t.blur = fix.accuracy ** 2; }
  else { t.blur += quiet / 1000 * WANDER[t.sport] ** 2; const pull = t.blur / (t.blur + fix.accuracy ** 2); t.here = { lat: t.here.lat + pull * (fix.lat - t.here.lat), lng: t.here.lng + pull * (fix.lng - t.here.lng) }; t.blur *= 1 - pull; }
  if (t.phase === "paused") return false;
  const last = t.points.at(-1), h = Number.isFinite(fix.altitude ?? NaN) ? { h: Math.round(fix.altitude! * 10) / 10 } : {};
  const keep = (d: number) => { t.distance = d; t.points.push({ ...t.here!, t: movingSeconds(t, fix.at), d, ...h }); t.keptAt = fix.at; t.strange = 0; return true; };
  if (!last || t.restart) { if (last) t.breaks.push(t.points.length); t.restart = false; return keep(t.distance); }

  const moved = metresBetween(last, t.here), seconds = (fix.at - t.keptAt) / 1000, enough = Math.max(4, Math.min(12, fix.accuracy * .5));
  if (moved < (t.phase === "waiting" ? Math.max(9, enough) : enough)) {
    if (t.auto && t.phase === "going" && fix.at - t.keptAt > STILL) { stopClock(t, Math.max(t.since ?? 0, t.keptAt + 2000)); t.phase = "waiting"; }
    return false;
  }
  if (moved / seconds > TOP[t.sport]) {
    // One jump is a bad guess. Several in the new place mean the old one was wrong, so carry on from here.
    if (++t.strange < 5) { t.here = { lat: last.lat, lng: last.lng }; t.blur = fix.accuracy ** 2 * 4; return false; }
    t.here = { lat: fix.lat, lng: fix.lng }; t.breaks.push(t.points.length); return keep(t.distance);
  }
  if (t.phase === "waiting") { t.phase = "going"; t.since = fix.at - Math.min(seconds * 1000, moved / (TOP[t.sport] / 3.5) * 1000); }
  if (seconds > SILENT / 1000) t.bridged += seconds;
  return keep(t.distance + moved);
}
/** Metres a second over the last stretch, or null while there is too little to say. */
export function speedNow(t: Tracker, now: number, over = 25): number | null {
  const last = t.points.at(-1); if (!last || t.phase !== "going" || now - t.keptAt > 15_000) return null;
  const from = t.breaks.at(-1) ?? 0; let i = t.points.length - 1; while (i > from && last.t - t.points[i].t < over) i--;
  const first = t.points[i], seconds = last.t - first.t, metres = last.d - first.d; return seconds >= 8 && metres >= 12 ? metres / seconds : null;
}
export type Signal = "off" | "searching" | "weak" | "good";
export const signalOf = (t: Pick<Tracker, "accuracy" | "heardAt">, now: number): Signal => t.accuracy === null ? "searching" : now - t.heardAt > 15_000 ? "searching" : t.accuracy > GOOD_ENOUGH ? "searching" : t.accuracy > 20 ? "weak" : "good";
