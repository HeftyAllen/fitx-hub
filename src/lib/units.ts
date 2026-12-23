// Unit conversion + formatting helpers. Canonical storage is metric (kg, cm).
import { parseMeasurement } from "./onboarding";

export type UnitSystem = "metric" | "imperial";

export const LBS_PER_KG = 2.20462;
export const kgToLbs = (kg: number) => kg * LBS_PER_KG;
export const lbsToKg = (lbs: number) => lbs / LBS_PER_KG;
export const cmToIn  = (cm: number) => cm / 2.54;
export const inToCm  = (inch: number) => inch * 2.54;

export function formatWeight(kg: number | null | undefined, units: UnitSystem = "metric", digits = 1): string {
  if (kg == null || isNaN(Number(kg))) return "—";
  return units === "imperial"
    ? `${kgToLbs(Number(kg)).toFixed(digits)} lbs`
    : `${Number(kg).toFixed(digits)} kg`;
}

export function weightLabel(units: UnitSystem) {
  return units === "imperial" ? "lbs" : "kg";
}

export function heightLabel(units: UnitSystem) {
  return units === "imperial" ? "ft/in" : "cm";
}

export function formatHeight(cm: number | null | undefined, units: UnitSystem = "metric"): string {
  if (cm == null || isNaN(Number(cm))) return "—";
  const v = Number(cm);
  if (units === "metric") return `${Math.round(v)} cm`;
  const totalIn = cmToIn(v);
  const ft = Math.floor(totalIn / 12);
  const inch = Math.round(totalIn - ft * 12);
  return `${ft}'${inch}"`;
}

// Convert a user-entered weight (in their preferred unit) to kg for storage.
export function normalizeWeightToKg(value: number, units: UnitSystem): number {
  return units === "imperial" ? lbsToKg(value) : value;
}

export const plural = (count: number, one: string, many = `${one}s`) => count === 1 ? one : many;
export const countOf = (count: number, one: string, many?: string) => `${count.toLocaleString()} ${plural(count, one, many)}`;
/** Everything is stored in kilograms and converted only to show it. */
export const showWeight = (kg: number, units?: string) => Math.round(kg * (units === "imperial" ? LBS_PER_KG : 1) * 10) / 10;
export function showVolume(kg: number, units?: string) {
  const amount = Math.round(kg * (units === "imperial" ? LBS_PER_KG : 1));
  return `${amount >= 10_000 ? `${(amount / 1000).toFixed(1)}k` : amount.toLocaleString()} ${weightLabel(units === "imperial" ? "imperial" : "metric")}`;
}

/** The same limits as sign-up, wherever a body weight is typed. Returns kilograms, or what to fix. */
export function readBodyWeight(typed: string, units?: string): { kg: number } | { error: string } {
  const value = parseMeasurement(typed), imperial = units === "imperial";
  const kg = value === null ? null : imperial ? value / LBS_PER_KG : value;
  if (kg === null || kg < 20 || kg > 650) return { error: imperial ? "Enter a weight between 45 and 1,430 lbs." : "Enter a weight between 20 and 650 kg." };
  return { kg: Math.round(kg * 100) / 100 };
}
/** Accepts 178, 5.9, 5'10" and 5 ft 10. Returns centimetres, or what to fix. */
export function readHeight(typed: string, units?: string): { cm: number } | { error: string } {
  let cm: number | null;
  if (units === "imperial") {
    const parts = typed.trim().match(/^(\d+)\s*(?:'|’|ft|feet)\s*(\d+(?:[.,]\d+)?)?\s*(?:"|”|in|inches)?$/i), feet = parseMeasurement(typed);
    cm = parts ? Number(parts[1]) * 30.48 + (parts[2] ? Number(parts[2].replace(",", ".")) * 2.54 : 0) : feet === null ? null : feet * 30.48;
  } else cm = parseMeasurement(typed);
  if (cm === null || cm < 60 || cm > 300) return { error: units === "imperial" ? "Enter a height such as 5'10\"." : "Enter a height between 60 and 300 cm." };
  return { cm: Math.round(cm * 100) / 100 };
}
export function showHeight(cm: number, units?: string) {
  if (units !== "imperial") return String(Math.round(cm * 10) / 10);
  const inches = Math.round(cm / 2.54);
  return `${Math.floor(inches / 12)}'${inches % 12}"`;
}
interface BodyProfile { height?: unknown; heightUnit?: unknown; weight?: unknown; weightUnit?: unknown }
export function profileKg(profile?: BodyProfile | null): number | null {
  const value = parseMeasurement(String(profile?.weight ?? ""));
  return value === null ? null : profile?.weightUnit === "lbs" ? value * 0.453592 : value;
}
export function profileCm(profile?: BodyProfile | null): number | null {
  const value = parseMeasurement(String(profile?.height ?? ""));
  return value === null ? null : profile?.heightUnit === "ft" ? value * 30.48 : value;
}
