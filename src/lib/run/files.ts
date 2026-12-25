import { metresBetween, type Point } from "./geo";
import { MILE } from "./stats";
import type { Sport } from "./tracker";

export interface FileRun { name: string; at: number; sport: Sport; points: Point[]; breaks: number[]; distance: number; seconds: number }
const kids = (node: Element | Document, name: string) => [...node.getElementsByTagNameNS("*", name)];
const textOf = (node: Element | Document, name: string) => kids(node, name)[0]?.textContent?.trim() ?? "";
const TOO_BIG = 40 * 1024 * 1024;
const sportFrom = (text: string): Sport => /bik|cycl|ride/i.test(text) ? "ride" : /hik|trek/i.test(text) ? "hike" : /walk/i.test(text) ? "walk" : "run";

/** Reads a GPX or TCX file from Garmin, Strava, Coros, Suunto, Polar and the rest. Runs on the phone; the file is never uploaded. */
export function readRunFile(xml: string, filename = ""): FileRun {
  if (xml.length > TOO_BIG) throw new Error("That file is too big to be one activity.");
  if (/<!(DOCTYPE|ENTITY)/i.test(xml.slice(0, 5000))) throw new Error("That file can't be read safely. Export it again as GPX.");
  const page = new DOMParser().parseFromString(xml, "application/xml"); if (page.getElementsByTagName("parsererror").length) throw new Error("That file is damaged. Export it again as GPX.");
  const tcx = kids(page, "Trackpoint"), gpx = kids(page, "trkpt"), rows = tcx.length ? tcx : gpx;
  if (!rows.length) throw new Error(/\.fit$/i.test(filename) ? "FitX can't read FIT files. Export it as GPX instead." : "There is no route in that file. Export it as GPX or TCX.");
  const points: Point[] = [], breaks: number[] = []; let start = 0, before = 0, moving = 0, block: Element | null = null;
  for (const row of rows) {
    const lat = Number(tcx.length ? textOf(row, "LatitudeDegrees") || NaN : row.getAttribute("lat") ?? NaN), lng = Number(tcx.length ? textOf(row, "LongitudeDegrees") || NaN : row.getAttribute("lon") ?? NaN), time = Date.parse(textOf(row, tcx.length ? "Time" : "time")), height = textOf(row, tcx.length ? "AltitudeMeters" : "ele");
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (!lat && !lng) || !Number.isFinite(time)) continue;
    const last = points.at(-1), fresh = !last || row.parentElement !== block; block = row.parentElement;
    if (last && time <= before) continue; if (!last) start = time;
    const gap = last ? (time - before) / 1000 : 0, moved = last ? metresBetween(last, { lat, lng }) : 0;
    // Watches write a point every few seconds. A longer hole without movement is a pause.
    const stopped = !!last && ((fresh && gap > 10) || (gap > 30 && moved / gap < .4)); if (stopped) breaks.push(points.length); else moving += gap; before = time;
    points.push({ lat, lng, t: moving, d: (last?.d ?? 0) + (stopped ? 0 : moved), ...(height && Number.isFinite(Number(height)) ? { h: Number(height) } : {}) });
  }
  if (points.length < 2) throw new Error("That file has a route but no times, so it can't be added as an activity.");
  const kind = tcx.length ? kids(page, "Activity")[0]?.getAttribute("Sport") ?? "" : textOf(kids(page, "trk")[0] ?? page, "type"), name = tcx.length ? "" : textOf(kids(page, "trk")[0] ?? page, "name");
  const distance = points.at(-1)!.d; if (distance < 20) throw new Error("Nobody moved in that file.");
  return { name: name.slice(0, 80), at: start, sport: sportFrom(`${kind} ${name}`), points, breaks, distance, seconds: moving };
}
const safe = (text: string) => text.replace(/[<>&"']/g, letter => `&#${letter.charCodeAt(0)};`);
/** A file any other running app can open, so nobody's runs are stuck here. How long a pause was isn't kept, so each one is written as a minute. */
export function toGpx(name: string, sport: Sport, at: number, points: Point[], breaks: number[]) {
  const cuts = [0, ...breaks, points.length], parts = cuts.slice(1).map((to, i) => points.slice(cuts[i], to)).filter(part => part.length);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="FitX Journey" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${safe(name)}</name><type>${sport === "ride" ? "cycling" : sport === "walk" ? "walking" : sport === "hike" ? "hiking" : "running"}</type>${parts.map((part, i) => `<trkseg>${part.map(point => `<trkpt lat="${point.lat.toFixed(6)}" lon="${point.lng.toFixed(6)}">${point.h === undefined ? "" : `<ele>${point.h}</ele>`}<time>${new Date(at + (point.t + i * 60) * 1000).toISOString()}</time></trkpt>`).join("")}</trkseg>`).join("")}</trk></gpx>`;
}
/** "5", "5,2", "5.2 km" or "3 mi", as metres. */
export function readDistance(typed: string, units: "metric" | "imperial"): number | null {
  const found = typed.trim().toLowerCase().match(/^(\d{1,3}(?:[.,]\d{1,3})?)\s*(km|k|mi|miles?)?$/); if (!found) return null;
  const amount = Number(found[1].replace(",", ".")), miles = found[2] ? found[2].startsWith("mi") : units === "imperial", metres = amount * (miles ? MILE : 1000); return metres >= 50 && metres <= 300_000 ? Math.round(metres) : null;
}
/** "28", "28:30" or "1:02:10", as seconds. A bare number is minutes. */
export function readDuration(typed: string): number | null {
  const parts = typed.trim().split(":"); if (!parts.length || parts.length > 3 || !parts.every(part => /^\d{1,3}$/.test(part)) || parts.slice(1).some(part => Number(part) > 59)) return null;
  const [a, b = 0, c = 0] = parts.map(Number), seconds = parts.length === 3 ? a * 3600 + b * 60 + c : a * 60 + b; return seconds >= 30 && seconds <= 48 * 3600 ? seconds : null;
}
