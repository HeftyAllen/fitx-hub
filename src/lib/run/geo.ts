/** Where on earth, how far, and how to keep a long line small. No map and no browser needed. */
export interface Place { lat: number; lng: number }
/** `t` is seconds of moving time, `d` metres so far, `h` metres above the sea when the phone knows it. */
export interface Point extends Place { t: number; d: number; h?: number }

const RAD = Math.PI / 180, EARTH = 6371008.8;
export function metresBetween(a: Place, b: Place) {
  const lat = (b.lat - a.lat) * RAD, lng = (b.lng - a.lng) * RAD, x = Math.sin(lat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(lng / 2) ** 2;
  return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(x)));
}
/** Metres east and north of the first point. Good to well under a metre over any distance on foot. */
export function flatten(line: Place[]): [number, number][] {
  if (!line.length) return [];
  const origin = line[0], wide = Math.cos(origin.lat * RAD) * RAD * EARTH, high = RAD * EARTH;
  return line.map(point => [(point.lng - origin.lng) * wide, (point.lat - origin.lat) * high]);
}

/* Whole numbers as short text, each stored as the difference from the one before. The same idea as Google's route format. */
function writeNumber(value: number) {
  let left = value < 0 ? ~(value << 1) : value << 1, text = "";
  while (left >= 0x20) { text += String.fromCharCode((0x20 | (left & 0x1f)) + 63); left >>= 5; }
  return text + String.fromCharCode(left + 63);
}
function readNumbers(text: string) {
  const out: number[] = [];
  for (let at = 0; at < text.length;) {
    let shift = 0, value = 0, byte = 0;
    do { byte = text.charCodeAt(at++) - 63; if (!(byte >= 0)) return out; value |= (byte & 0x1f) << shift; shift += 5; } while (byte >= 0x20 && at < text.length);
    out.push(value & 1 ? ~(value >> 1) : value >> 1);
  }
  return out;
}
const pack = (rows: number[][]) => { const last: number[] = []; return rows.map(row => row.map((value, i) => { const text = writeNumber(value - (last[i] ?? 0)); last[i] = value; return text; }).join("")).join(""); };
function unpack(text: string, width: number) {
  const numbers = readNumbers(text), rows: number[][] = [], last = Array<number>(width).fill(0);
  for (let i = 0; i + width <= numbers.length; i += width) rows.push(last.map((_, j) => last[j] += numbers[i + j]));
  return rows;
}
export const encodeLine = (line: Place[]) => pack(line.map(point => [Math.round(point.lat * 1e5), Math.round(point.lng * 1e5)]));
export const decodeLine = (text: string): Place[] => unpack(text, 2).map(([lat, lng]) => ({ lat: lat / 1e5, lng: lng / 1e5 }));
/** Everything about a run in one line of text: about eight letters for every few metres. */
export function encodeTrack(points: Point[]) {
  const high = points.some(point => point.h !== undefined); let h = points.find(point => point.h !== undefined)?.h ?? 0;
  return (high ? "h" : "f") + pack(points.map(point => { h = point.h ?? h; return [Math.round(point.lat * 1e5), Math.round(point.lng * 1e5), Math.round(point.t), Math.round(point.d), ...(high ? [Math.round(h)] : [])]; }));
}
export function decodeTrack(text: string): Point[] {
  const high = text[0] === "h"; if (!high && text[0] !== "f") return [];
  return unpack(text.slice(1), high ? 5 : 4).map(([lat, lng, t, d, h]) => ({ lat: lat / 1e5, lng: lng / 1e5, t, d, ...(high ? { h } : {}) }));
}

/** Drops points that a straight line would pass through anyway. `loose` is how many metres off it may be. */
export function simplify<T extends Place>(line: T[], loose: number): T[] {
  if (line.length < 3) return line;
  const flat = flatten(line), keep = new Uint8Array(line.length); keep[0] = keep[line.length - 1] = 1;
  const todo: [number, number][] = [[0, line.length - 1]];
  while (todo.length) {
    const [from, to] = todo.pop()!, [ax, ay] = flat[from], dx = flat[to][0] - ax, dy = flat[to][1] - ay, long = dx * dx + dy * dy; let far = 0, at = -1;
    for (let i = from + 1; i < to; i++) {
      const px = flat[i][0] - ax, py = flat[i][1] - ay, along = long ? Math.max(0, Math.min(1, (px * dx + py * dy) / long)) : 0, off = Math.hypot(px - along * dx, py - along * dy);
      if (off > far) { far = off; at = i; }
    }
    if (far > loose) { keep[at] = 1; todo.push([from, at], [at, to]); }
  }
  return line.filter((_, i) => keep[i]);
}
/** A line of at most `most` points that still looks like the run. */
export function sketch(line: Place[], most = 90): Place[] {
  let loose = 4, out = simplify(line, loose);
  while (out.length > most) { loose *= 1.5; out = simplify(line, loose); }
  return out;
}

/** The first and last stretch, where someone lives or works, taken off. Nothing is left when the run is too short to hide it. */
export function hideEnds(line: Place[], metres: number): Place[] {
  if (metres <= 0 || line.length < 2) return line;
  // Anywhere near the start or the finish goes, so passing your own gate halfway doesn't give it away either.
  const ends = [line[0], line.at(-1)!], near = (point: Place) => ends.some(end => metresBetween(point, end) < metres);
  const first = line.findIndex(point => !near(point)); if (first < 0) return [];
  let last = line.length - 1; while (near(line[last])) last--;
  const middle = line.slice(first, last + 1).filter(point => !near(point));
  return middle.length > 1 ? middle : [];
}
/** The same shape, moved to the middle of the ocean, so it can be drawn but not found on a map. */
export function shapeOnly(line: Place[]): Place[] {
  const flat = flatten(line); if (!flat.length) return [];
  const xs = flat.map(point => point[0]), ys = flat.map(point => point[1]), x = (Math.min(...xs) + Math.max(...xs)) / 2, y = (Math.min(...ys) + Math.max(...ys)) / 2;
  return flat.map(([px, py]) => ({ lat: (py - y) / (RAD * EARTH), lng: (px - x) / (RAD * EARTH) }));
}
/** The line as positions inside a box, keeping its proportions and north up. */
export function fitTo(line: Place[], width: number, height: number, edge: number): [number, number][] {
  const flat = flatten(line); if (!flat.length) return [];
  const xs = flat.map(point => point[0]), ys = flat.map(point => point[1]), left = Math.min(...xs), top = Math.max(...ys), wide = Math.max(...xs) - left, high = top - Math.min(...ys);
  const scale = Math.min((width - edge * 2) / Math.max(wide, 1), (height - edge * 2) / Math.max(high, 1)), x = (width - wide * scale) / 2, y = (height - high * scale) / 2;
  return flat.map(([px, py]) => [x + (px - left) * scale, y + (top - py) * scale]);
}
