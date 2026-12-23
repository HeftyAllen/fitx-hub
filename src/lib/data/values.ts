import { Timestamp } from "firebase/firestore";

/** Values as PostgreSQL stores them: plain JSON, with times as {"$ts": microseconds}. */
export type Wire = null | boolean | number | string | Wire[] | { [key: string]: Wire };
export type WireMap = { [key: string]: Wire };

/** Same `code` values as Firebase, so existing error handling keeps working. */
export class DataError extends Error {
  constructor(public code: string, message: string) { super(message); this.name = "FirebaseError"; }
}
export const denied = () => new DataError("permission-denied", "Missing or insufficient permissions.");
export const offline = () => new DataError("unavailable", "Failed to get document because the client is offline.");

export class ServerNow { readonly kind = "serverTimestamp"; }
export class RemoveField { readonly kind = "deleteField"; }
export class FieldPath {
  readonly segments: string[];
  constructor(...segments: string[]) { this.segments = segments; }
}

const isPlain = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
const isTimestamp = (value: unknown): value is Timestamp => value instanceof Timestamp
  || (typeof value === "object" && value !== null && "seconds" in value && "nanoseconds" in value && "toMillis" in value);
export const isWireTime = (value: Wire | undefined): value is { $ts: number } =>
  typeof value === "object" && value !== null && !Array.isArray(value) && typeof value.$ts === "number";
export const isWireNow = (value: Wire | undefined): value is { $now: true } =>
  typeof value === "object" && value !== null && !Array.isArray(value) && value.$now === true;

export function encode(value: unknown, where = "data"): Wire {
  if (value === null) return null;
  if (typeof value === "boolean" || typeof value === "string") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : { $num: String(value) };
  if (value instanceof ServerNow) return { $now: true };
  if (value instanceof Date) return { $ts: value.getTime() * 1000 };
  if (isTimestamp(value)) return { $ts: value.seconds * 1_000_000 + Math.floor(value.nanoseconds / 1000) };
  if (Array.isArray(value)) return (value as unknown[]).map((item, index) => encode(item, `${where}[${index}]`));
  if (isPlain(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, encode(item, `${where}.${key}`)]));
  throw new DataError("invalid-argument", `Unsupported field value: ${value === undefined ? "undefined" : typeof value} (found in ${where})`);
}

/** `at` is when an unsent save was made. Until the server answers, its time reads as null, or as that estimate if asked for. */
export function decode(value: Wire, estimate = false, at = 0): unknown {
  if (Array.isArray(value)) return value.map(item => decode(item, estimate, at));
  if (typeof value !== "object" || value === null) return value;
  if (isWireTime(value)) return new Timestamp(Math.floor(value.$ts / 1_000_000), (((value.$ts % 1_000_000) + 1_000_000) % 1_000_000) * 1000);
  if (isWireNow(value)) return estimate ? Timestamp.fromMillis(at) : null;
  if (typeof value.$num === "string") return Number(value.$num);
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, decode(item, estimate, at)]));
}

export type Write =
  | { op: "set"; path: string; data: WireMap }
  | { op: "merge" | "update"; path: string; fields: [string[], Wire?][] }
  | { op: "delete"; path: string }
  | { op: "check"; path: string };

/** A merge touches each leaf on its own, so sibling fields inside nested maps survive. */
export function mergeFields(data: Record<string, unknown>, prefix: string[] = []): [string[], Wire?][] {
  return Object.entries(data).flatMap(([key, value]): [string[], Wire?][] => {
    const path = [...prefix, key];
    if (value instanceof RemoveField) return [[path]];
    if (isPlain(value) && Object.keys(value).length) return mergeFields(value, path);
    return [[path, encode(value, path.join("."))]];
  });
}
export function updateFields(first: unknown, second?: unknown, rest: unknown[] = []): [string[], Wire?][] {
  const pairs: [string | FieldPath, unknown][] = typeof first === "string" || first instanceof FieldPath
    ? Array.from({ length: (rest.length + 2) / 2 }, (_, index) => [first, second, ...rest].slice(index * 2, index * 2 + 2) as [string | FieldPath, unknown])
    : Object.entries(first as Record<string, unknown>);
  return pairs.map(([key, value]) => {
    const path = key instanceof FieldPath ? key.segments : key.split(".");
    return value instanceof RemoveField ? [path] : [path, encode(value, path.join("."))];
  });
}
function put(target: WireMap, path: string[], value: Wire | undefined): WireMap {
  const [key, ...rest] = path;
  const next = { ...target };
  if (!rest.length) { if (value === undefined) delete next[key]; else next[key] = value; return next; }
  const child = target[key];
  const isMap = typeof child === "object" && child !== null && !Array.isArray(child) && !isWireTime(child);
  if (!isMap && value === undefined) return next;
  next[key] = put(isMap ? child as WireMap : {}, rest, value);
  return next;
}
export function applyWrite(current: WireMap | null, write: Write): WireMap | null {
  if (write.op === "set") return write.data;
  if (write.op === "delete") return null;
  if (write.op === "check" || (write.op === "update" && !current)) return current;
  return write.fields.reduce((data, [path, value]) => put(data, path, value), current ?? {});
}

/** Unsent times sort as the newest, the way Firestore orders them. */
const rank = (value: Wire | undefined) => value === undefined || value === null ? 0 : typeof value === "boolean" ? 1 : typeof value === "number" ? 2
  : isWireTime(value) || isWireNow(value) ? 3 : typeof value === "string" ? 4 : 5;
export function compare(a: Wire | undefined, b: Wire | undefined): number {
  const type = rank(a) - rank(b);
  if (type) return type;
  if (isWireNow(a) || isWireNow(b)) return Number(isWireNow(a)) - Number(isWireNow(b));
  if (isWireTime(a) && isWireTime(b)) return a.$ts - b.$ts;
  if (typeof a === "number" || typeof a === "boolean") return Number(a) - Number(b);
  if (typeof a === "string") return a < (b as string) ? -1 : a > (b as string) ? 1 : 0;
  return 0;
}
